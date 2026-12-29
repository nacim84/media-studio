"""Offline queue contract tests: python3 -B -m unittest discover -s renderer/astra-scene."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import worker


class PreviewTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.job = Path(folder.name)
        (self.job / 'lease').touch()
        self.request = self.job / 'request.json'
        self.scene = json.loads((worker.ROOT / 'fixture.json').read_text())

    def test_only_previews_may_be_static(self):
        for obj in self.scene['objects']:
            obj['motion'] = obj['motion'][:1]
        self.request.write_text(json.dumps({'scene': self.scene, 'output': 'png'}))

        def render_frame(job, args, folder, deadline):
            self.assertEqual((args[0], args[-1]), ('blender', 'preview'))
            (folder / 'frame-0001.png').write_bytes(b'preview')

        with patch.object(worker, 'run_job', side_effect=render_frame) as run:
            worker.render(self.job)
            run.assert_called_once()
        self.assertEqual((self.job / 'output.png').read_bytes(), b'preview')
        self.request.write_text(json.dumps({'scene': self.scene}))
        with self.assertRaises(ValueError):
            worker.read_scene(self.request)

    def test_render_options_are_versioned_and_bounded(self):
        def read(**options):
            spec = {'version': 2, 'aspectRatio': '9:16', 'resolution': '720p', 'duration': 10, **options}
            self.request.write_text(json.dumps({'scene': self.scene, 'render': spec}))
            return worker.read_scene(self.request)[2]

        self.assertEqual(read(), (720, 1280, 240))
        self.assertEqual(read(resolution='360p', duration=3), (360, 640, 72))
        self.assertEqual(read(aspectRatio='1:1'), (720, 720, 240))
        self.assertEqual(read(aspectRatio='16:9'), (1280, 720, 240))
        for options in ({'version': 3}, {'duration': 2}, {'duration': 11}, {'duration': 3.5},
                        {'aspectRatio': '4:3'}, {'resolution': '1080p'}, {'fps': 60}):
            with self.subTest(options=options), self.assertRaises(ValueError):
                read(**options)
        self.scene['objects'][0]['motion'][1]['at'] = 0.006
        self.assertEqual(read(), (720, 1280, 240))
        with self.assertRaises(ValueError):
            read(duration=3)

    def test_camera_only_motion_must_not_cross_target(self):
        for obj in self.scene['objects']:
            obj['motion'] = obj['motion'][:1]
        camera = self.scene['camera']
        camera['endPosition'] = [1, -6, 3]
        self.request.write_text(json.dumps({'scene': self.scene}))
        self.assertEqual(worker.read_scene(self.request)[2], (640, 360, 120))
        camera['endPosition'] = [2 * b - a for a, b in zip(camera['position'], camera['target'])]
        self.request.write_text(json.dumps({'scene': self.scene}))
        with self.assertRaises(ValueError):
            worker.read_scene(self.request)

    def test_no_extra_options_or_invalid_geometry(self):
        for options in ({'output': 'jpg'}, {'output': 'png', 'frames': 2}):
            self.request.write_text(json.dumps({'scene': self.scene, **options}))
            with self.assertRaises(ValueError):
                worker.read_scene(self.request)
        self.scene['objects'][0]['vertices'] = [[0, 0, 0]]
        self.request.write_text(json.dumps({'scene': self.scene, 'output': 'png'}))
        with self.assertRaises(ValueError):
            worker.read_scene(self.request)
