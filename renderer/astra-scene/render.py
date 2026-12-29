"""Trusted Blender script: build a bounded scene from validated data, never from code."""
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def build(spec):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 2
    scene.render.resolution_x = 640
    scene.render.resolution_y = 360
    scene.render.resolution_percentage = 100
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 1, 120
    scene.render.image_settings.file_format = 'PNG'
    world = scene.world = bpy.data.worlds.new('Sky')
    world.use_nodes = True
    background = world.node_tree.nodes.get('Background')
    background.inputs['Color'].default_value = (*spec['sky'], 1)
    background.inputs['Strength'].default_value = 0.5

    camera = spec['camera']
    bpy.ops.object.camera_add(location=camera['position'])
    scene.camera = bpy.context.object
    scene.camera.data.lens = camera['lens']
    scene.camera.data.dof.use_dof = True
    scene.camera.data.dof.focus_distance = (scene.camera.location - Vector(camera['target'])).length
    scene.camera.data.dof.aperture_fstop = 2.8
    aim(scene.camera, camera['target'])
    for light in spec['lights']:
        bpy.ops.object.light_add(type='AREA', location=light['position'])
        lamp = bpy.context.object
        lamp.data.color, lamp.data.energy, lamp.data.size = light['color'], light['power'], light['size']
        aim(lamp, light['target'])

    primitives = {
        'cube': bpy.ops.mesh.primitive_cube_add, 'sphere': bpy.ops.mesh.primitive_uv_sphere_add,
        'cylinder': bpy.ops.mesh.primitive_cylinder_add, 'cone': bpy.ops.mesh.primitive_cone_add,
        'torus': bpy.ops.mesh.primitive_torus_add, 'plane': bpy.ops.mesh.primitive_plane_add,
    }
    for desc in spec['objects']:
        shape = desc['shape']
        if shape == 'mesh':
            mesh = bpy.data.meshes.new('Mesh')
            mesh.from_pydata(desc['vertices'], [], desc['triangles'])
            mesh.update()
            obj = bpy.data.objects.new('Subject', mesh)
            scene.collection.objects.link(obj)
        else:
            primitives[shape]()
            obj = bpy.context.object
        if shape in ('sphere', 'torus', 'mesh'):
            for face in obj.data.polygons:
                face.use_smooth = True
        mat = bpy.data.materials.new('Surface')
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = (*desc['color'], 1)
        bsdf.inputs['Roughness'].default_value = desc['roughness']
        obj.data.materials.append(mat)
        for key in desc['motion']:
            frame = 1 + round(119 * key['at'])
            obj.location, obj.rotation_euler, obj.scale = key['position'], key['rotation'], key['scale']
            for prop in ('location', 'rotation_euler', 'scale'):
                obj.keyframe_insert(data_path=prop, frame=frame)
    scene.frame_set(1)
    return scene


if __name__ == '__main__':
    progress = Path(sys.argv[sys.argv.index('--') + 1])
    scene = build(json.loads(Path('scene.json').read_text()))
    if sys.argv[-1] == 'preview':
        scene.frame_end = 1
    scene.render.filepath = str(Path.cwd() / 'frame-')

    def on_frame(current, *_):
        pending = progress.with_suffix('.tmp')
        try:
            pending.write_text(json.dumps({'progress': round(100 * current.frame_current / current.frame_end)}))
            pending.replace(progress)
        except FileNotFoundError:
            return  # The requester removed the spool directory during cancellation.

    bpy.app.handlers.render_write.append(on_frame)
    bpy.ops.render.render(animation=True)
