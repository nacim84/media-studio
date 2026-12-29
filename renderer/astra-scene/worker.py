"""Run one bounded, data-only scene at a time; the spool is shared only with OpenTV."""
import json
import os
import re
import shutil
import signal
import stat
import subprocess
import tempfile
import time
from pathlib import Path

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError

ROOT = Path(__file__).resolve().parent
QUEUE = Path('/data/astra-scene-queue')
SCHEMA = Draft202012Validator(json.loads((ROOT / 'scene.schema.json').read_text()))
JOB = re.compile(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}')
MAX_BYTES = 256 * 1024
HD = {'16:9': (1280, 720), '9:16': (720, 1280), '1:1': (720, 720)}


def atomic_json(target, value):
    pending = target.with_suffix('.tmp')
    pending.write_text(json.dumps(value))
    pending.replace(target)


def render_spec(options):
    if not isinstance(options, dict) or set(options) != {'version', 'aspectRatio', 'resolution', 'duration'}:
        raise ValueError('bad render options')
    duration = options['duration']
    if (options['version'] != 2 or type(duration) is not int or not 3 <= duration <= 10 or
            options['resolution'] not in ('360p', '720p') or options['aspectRatio'] not in HD):
        raise ValueError('unsupported render options')
    width, height = HD[options['aspectRatio']]
    divisor = 1 if options['resolution'] == '720p' else 2
    return width // divisor, height // divisor, duration * 24


def camera_moves(camera):
    start = camera['position']
    end = camera.get('endPosition', start)
    delta = [b - a for a, b in zip(start, end)]
    target = [b - a for a, b in zip(start, camera['target'])]
    length_sq = sum(d * d for d in delta)
    # The camera must never cross its focus point, including between frames.
    t = min(1, max(0, sum(d * p for d, p in zip(delta, target)) / length_sq)) if length_sq else 0
    if sum((p - t * d) ** 2 for d, p in zip(delta, target)) < 1e-8:
        raise ValueError('invalid camera path')
    return length_sq > 0


def read_scene(request):
    info = request.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_BYTES:
        raise ValueError('bad request size or type')
    value = json.loads(request.read_bytes(), parse_constant=lambda _: None)
    preview = isinstance(value, dict) and value.get('output') == 'png'
    expected = {'scene', 'output'} if preview else {'scene'}
    if not isinstance(value, dict) or set(value) not in (expected, expected | {'render'}):
        raise ValueError('bad request shape')
    spec = render_spec(value['render']) if 'render' in value else (640, 360, 120)
    scene = value['scene']
    SCHEMA.validate(scene)
    if any(light['position'] == light['target'] for light in scene['lights']):
        raise ValueError('zero viewing direction')
    changed = camera_moves(scene['camera'])
    vertices = triangles = 0
    for obj in scene['objects']:
        points, faces = obj['vertices'], obj['triangles']
        vertices += len(points)
        triangles += len(faces)
        if obj['shape'] == 'mesh':
            if not points or not faces or any(len(set(face)) != 3 or max(face) >= len(points) for face in faces):
                raise ValueError('bad mesh indices')
        elif points or faces:
            raise ValueError('only mesh permits custom geometry')
        motion = obj['motion']
        frames = [1 + round(key['at'] * (spec[2] - 1)) for key in motion]
        if frames[0] != 1 or frames != sorted(set(frames)):
            raise ValueError('motion must start at zero and use increasing frames')
        changed |= any(any(key[field] != motion[0][field] for field in ('position', 'rotation', 'scale')) for key in motion[1:])
    if vertices > 8000 or triangles > 16000 or (not preview and not changed):
        raise ValueError('scene must contain bounded geometry and real motion for video')
    return scene, preview, spec


def active(job):
    try:
        return (job / 'request.json').is_file() and time.time() - (job / 'lease').stat().st_mtime < 20
    except FileNotFoundError:
        return False


def heartbeat():
    atomic_json(QUEUE / 'worker.json', {'version': 1, 'preview': True, 'renderVersion': 2})


def run_job(job, args, folder, deadline):
    with subprocess.Popen(args, cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, start_new_session=True) as process:
        try:
            while process.poll() is None:
                heartbeat()
                if not active(job):
                    raise InterruptedError()
                if time.monotonic() > deadline:
                    raise TimeoutError()
                time.sleep(1)
            if process.returncode:
                raise RuntimeError('renderer subprocess failed')
        finally:
            if process.poll() is None:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass


def render(job):
    try:
        scene, preview, spec = read_scene(job / 'request.json')
    except (OSError, ValueError, RecursionError, ArithmeticError, TypeError, ValidationError):
        if active(job):
            atomic_json(job / 'error.json', {'code': 'invalid_scene'})
        return
    deadline = time.monotonic() + 25 * 60
    try:
        with tempfile.TemporaryDirectory(prefix='astra-scene-') as name:
            folder = Path(name)
            (folder / 'scene.json').write_text(json.dumps({'scene': scene, 'spec': spec}, allow_nan=False))
            run_job(job, ['blender', '--background', '--factory-startup', '--disable-autoexec', '--threads', '2',
                          '--python-exit-code', '1', '--python', str(ROOT / 'render.py'), '--', str(job / 'progress.json'),
                          'preview' if preview else 'video'], folder, deadline)
            result = folder / ('frame-0001.png' if preview else 'render.mp4')
            if active(job):
                if not 0 < result.stat().st_size <= 50 * 1024 ** 2:
                    raise RuntimeError('bad output size')
                pending = job / 'output.part'
                shutil.copyfile(result, pending)
                pending.replace(job / ('output' + result.suffix))
    except InterruptedError:
        return  # The requester cancelled or abandoned the job.
    except (RuntimeError, ValueError, OSError) as error:
        if active(job):
            atomic_json(job / 'error.json', {'code': 'render_timeout' if isinstance(error, TimeoutError) else 'render_failed'})


def main():
    os.umask(0o077)
    while True:
        heartbeat()
        for job in sorted(QUEUE.iterdir()):
            if not JOB.fullmatch(job.name) or job.is_symlink() or not job.is_dir():
                continue
            try:
                if time.time() - job.stat().st_mtime > 3600:
                    shutil.rmtree(job)
                elif active(job) and not any((job / file).exists() for file in ('output.mp4', 'output.png', 'error.json')):
                    render(job)
            except FileNotFoundError:
                continue  # The server removed the request while the worker was checking it.
        time.sleep(1)


if __name__ == '__main__':
    main()
