"""Blender 4.5, run from the project root with --background --python art/build_models.py."""
import bpy
from math import cos, sin, pi
from pathlib import Path

root = Path(__file__).resolve().parent.parent
(root / "assets").mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0


def material(name, color, metal=0, rough=.55, emission=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    rgb = tuple((v / 255) ** 2.2 for v in bytes.fromhex(color)) + (1,)
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = rgb
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if emission:
        p.inputs['Emission Color'].default_value = rgb
        p.inputs['Emission Strength'].default_value = emission
    m.diffuse_color = rgb
    return m


def joint(name, loc=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.empty_display_size = .035
    obj.parent = parent
    obj.location = loc
    return obj


def finish(obj, parent, mat, loc, rot=(0, 0, 0)):
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    return obj


def box(parent, mat, loc, size, bevel=.008, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    for v in o.data.vertices:
        for i in range(3):
            v.co[i] *= size[i]
    if bevel:
        b = o.modifiers.new('Chamfer', 'BEVEL')
        b.width = min(bevel, min(size) * .44)
        b.segments = 2
        b.harden_normals = True
    return finish(o, parent, mat, loc, rot)


def oval(parent, mat, loc, size, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=1)
    o = bpy.context.object
    for v in o.data.vertices:
        for i in range(3):
            v.co[i] *= size[i] / 2
    for f in o.data.polygons:
        f.use_smooth = True
    return finish(o, parent, mat, loc, rot)


def drum(parent, mat, loc, r, h, aspect=1, n=32, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=h)
    o = bpy.context.object
    for v in o.data.vertices:
        v.co.y *= aspect
    for f in o.data.polygons:
        f.use_smooth = len(f.vertices) == 4
    return finish(o, parent, mat, loc, rot)


def mesh(parent, name, verts, faces, materials, slots=None):
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(verts, [], faces)
    for m in materials:
        geo.materials.append(m)
    if slots:
        for f, i in zip(geo.polygons, slots):
            f.material_index = i
    geo.update()
    obj = bpy.data.objects.new(name, geo)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def export(obj, name):
    # Combine rigid pieces under each joint. Preserve the pivot and material groups.
    bpy.ops.object.select_all(action='DESELECT')
    for pivot in [obj] + [p for p in obj.children_recursive if p.type == 'EMPTY']:
        chunks = [c for c in pivot.children if c.type == 'MESH']
        for c in chunks:
            c.select_set(True)
        if chunks:
            bpy.context.view_layer.objects.active = chunks[0]
            bpy.ops.object.convert(target='MESH')
            if len(chunks) > 1:
                bpy.ops.object.join()
            chunks[0].name = pivot.name + 'Surface'
        bpy.ops.object.select_all(action='DESELECT')
    for child in [obj] + list(obj.children_recursive):
        child.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(root / 'assets' / (name + '.glb')), export_format='GLB',
                              use_selection=True, export_animations=False, export_yup=True)
    bpy.ops.object.select_all(action='DESELECT')


black = material('Lacquer', '19202b', .36, .29)
gold = material('Brass', 'f1b85f', .56, .28)
cord = material('BurgundySilk', '942640', .07, .62)
cord_light = material('SilkRidge', 'd64942', .1, .52)
ivory = material('RaySkin', 'e4d7b6')
edge = material('PolishedEdge', 'e6f8ff', .62, .13, .22)
hamon = material('Hamon', 'bde5f4', .49, .21, .08)
flat = material('Steel', '8ca6c0', .63, .29)
ridge = material('Ridge', 'd6ecfd', .63, .18)
fuller = material('Fuller', '435874', .48, .24)
fabric = material('Undersuit', '202c3b', .02, .87)
rubber = material('Glove', '131a25', .03, .76)
gunmetal = material('Titanium', '475669', .34, .4)
trim = material('EdgeTrim', '8394a7', .3, .42)
team = material('Team', '2679b1', .22, .39)
visor = material('Visor', '071425', .54, .12)
neon = material('Optics', '70faff', .12, .23, .95)

sword = joint('Katana')
# The samples along the true cutting edge are also used by the game for swept collisions.
verts, faces, slots = [], [], []
rows = 72
for j in range(rows + 1):
    t = j / rows
    z = .122 + .803 * t
    width = (.038 - .009 * t) * (1 - .985 * max(0, (t - .91) / .09) ** 1.65)
    spine = .019 + .034 * t * t
    wave = .235 + .036 * sin(43 * t) + .022 * sin(93 * t)
    # Closed, diamond-like cross section with a narrow recessed fuller.
    profile = [(0, 0), (.055, -.001), (wave, -.0022), (.64, -.0042), (.7, -.0043),
               (.76, -.0032), (.85, -.0032), (.91, -.004), (1, -.003), (1, .003),
               (.91, .004), (.85, .0032), (.76, .0032), (.7, .0043), (.64, .0042),
               (wave, .0022), (.055, .001)]
    n = len(profile)
    for u, y in profile:
        verts.append((spine - width * (1 - u), y * min(1, (1.002-t)*14), z))
    if j:
        for k, slot in enumerate([0, 1, 2, 3, 4, 4, 3, 2, 3, 2, 3, 4, 4, 3, 2, 1, 0]):
            a = (j-1)*n+k
            b = (j-1)*n+(k+1)%n
            faces.append((a, b, b+n, a+n))
            slots.append(slot)
mesh(sword, 'Shinogi', verts, faces, [edge, hamon, flat, ridge, fuller], slots)
box(sword, gold, (0, 0, .107), (.041, .014, .039), .002)
for z in [.093, .096, .099]:
    box(sword, black, (0, 0, z), (.042, .015, .001), 0)
drum(sword, black, (0, 0, .08), .052, .009, .92, 48)
for z in [.0745, .0855]:
    drum(sword, gold, (0, 0, z), .053, .002, .92, 48)
    drum(sword, black, (0, 0, z), .0495, .003, .91, 48)
for j in range(12):
    a = 2*pi*j/12
    oval(sword, gold, (.036*cos(a), .033*sin(a), .08), (.019, .006, .016), (0, 0, a+.33))
drum(sword, ivory, (0, 0, -.063), .017, .268, .73)
for sign in [-1, 1]:
    verts, faces = [], []
    for i in range(225):
        t = i / 224
        a = sign * 2*pi*7*t
        z = -.192 + .25*t
        r = .0186 + sign*.0008*cos(a*2)
        for offset in [-.0055, .0055]:
            verts.append((r*cos(a), .75*r*sin(a), z+offset))
        if i:
            a = 2*i
            faces.append((a-2, a, a+1, a-1) if sign > 0 else (a-1, a+1, a, a-2))
    wrap = mesh(sword, 'BraidedSilk', verts, faces, [cord if sign == 1 else cord_light])
    wrap.modifiers.new('CordThickness', 'SOLIDIFY').thickness = .0008
for z in [-.2, .066]:
    drum(sword, black, (0, 0, z), .020, .013, .78)
    drum(sword, gold, (0, 0, z+.005), .0205, .0025, .78)
# Gloved right hand. Fingers wrap behind the guard, thumb crosses the index finger.
hand = joint('SwordHand', parent=sword)
oval(hand, fabric, (.023, -.003, -.012), (.045, .059, .102))
for i in range(4):
    z = .024 - .021*i
    box(hand, rubber, (-.006, -.013, z), (.054-i*.003, .025, .021), .009)
    box(hand, fabric, (-.021, .002, z), (.021, .033, .02), .009)
    box(hand, gunmetal, (-.009, -.026, z), (.023, .005, .012), .002)
oval(hand, rubber, (.014, -.024, .022), (.063, .031, .03), (0, -.52, .14))
box(hand, black, (.042, -.006, -.01), (.012, .04, .062), .005)
export(sword, 'katana')


# Articulated arena suit. Blender +Y is the player's forward direction.
actor = joint('Operator')
hips = joint('Hips', (0, 0, .89), actor)
box(hips, fabric, (0, 0, .006), (.39, .25, .234), .063)
box(hips, rubber, (0, 0, .088), (.43, .279, .091), .028)
box(hips, trim, (0, .145, .088), (.109, .025, .058), .007)
chest = joint('Chest', (0, 0, .13), hips)
oval(chest, fabric, (0, 0, .202), (.517, .296, .503))
box(chest, gunmetal, (0, .026, .254), (.473, .308, .333), .084)
for i in range(3):
    box(chest, black, (0, .128, .006+.05*i), (.346+.023*i, .066, .053), .014)
box(chest, team, (0, .157, .298), (.417, .085, .186), .032, (.16, 0, 0))
box(chest, black, (0, -.146, .252), (.37, .13, .354), .042)
box(chest, team, (0, -.205, .264), (.268, .055, .281), .018)
for i in range(3):
    box(chest, rubber, (0, -.233, .16 + .035*i), (.19, .013, .013), .002)
box(chest, neon, (0, -.238, .344), (.164, .012, .012), .003)
drum(chest, black, (0, 0, .422), .135, .111, .88)
helmet = joint('Helmet', (0, .006, .582), chest)
oval(helmet, team, (0, -.015, .037), (.341, .352, .359))
box(helmet, gunmetal, (0, .035, -.041), (.284, .306, .188), .07)
box(helmet, visor, (0, .117, .057), (.326, .172, .142), .058)
box(helmet, neon, (0, .205, .065), (.219, .008, .016), .003)
box(helmet, team, (0, .088, .139), (.331, .221, .059), .026, (-.076, 0, 0))
box(helmet, black, (0, .176, -.055), (.144, .08, .104), .021)
for i in range(4):
    box(helmet, trim, (0, .217, -.084 + .019*i), (.089, .01, .006), .002)
for side, name in [(-1, 'R'), (1, 'L')]:
    x = side
    drum(helmet, black, (x*.167, -.025, .006), .073, .045, 1, 16, (0, pi/2, 0))
    drum(helmet, team, (x*.191, -.025, .006), .051, .012, 1, 16, (0, pi/2, 0))
    box(helmet, gunmetal, (x*.078, .019, .193), (.034, .16, .026), .01)
    box(chest, rubber, (x*.176, .131, .373), (.052, .148, .14), .013, (.32, 0, 0))
    box(chest, trim, (x*.174, .202, .389), (.057, .025, .045), .004)
    box(chest, neon, (x*.055, .205, .306), (.119, .009, .021), .003, (0, x*-.38, 0))
    box(hips, gunmetal, (x*.157, .135, .069), (.104, .064, .112), .019)
    box(hips, black, (x*.157, .171, .078), (.101, .021, .036), .005)
    arm = joint('Arm'+name, (x*.298, 0, .35), chest)
    oval(arm, fabric, (0, 0, -.149), (.161, .175, .38))
    box(arm, team, (x*.017, 0, -.034), (.193, .236, .195), .062, (0, -x*.18, 0))
    box(arm, trim, (x*.103, 0, -.054), (.023, .16, .069), .01)
    drum(arm, rubber, (0, 0, -.208), .084, .054)
    elbow = joint('Forearm'+name, (0, 0, -.307), arm)
    oval(elbow, rubber, (0, 0, -.11), (.156, .146, .345))
    box(elbow, gunmetal, (x*.02, 0, -.14), (.135, .153, .197), .036)
    box(elbow, team, (x*.075, 0, -.121), (.033, .098, .144), .013)
    drum(elbow, black, (0, 0, -.257), .063, .056)
    box(elbow, rubber, (0, .014, -.33), (.119, .126, .145), .042)
    leg = joint('Thigh'+name, (x*.121, 0, 0), hips)
    oval(leg, fabric, (0, 0, -.179), (.206, .23, .486))
    box(leg, gunmetal, (0, .055, -.201), (.183, .133, .258), .037)
    box(leg, black, (0, -.009, -.24), (.221, .214, .059), .013)
    shin = joint('Shin'+name, (0, 0, -.41), leg)
    oval(shin, rubber, (0, 0, -.159), (.173, .176, .44))
    box(shin, team, (0, .089, -.021), (.174, .101, .153), .043)
    box(shin, gunmetal, (0, .045, -.2), (.15, .137, .232), .037)
    foot = joint('Boot'+name, (0, 0, -.374), shin)
    box(foot, rubber, (0, .048, -.02), (.191, .294, .157), .041)
    box(foot, gunmetal, (0, .103, -.047), (.193, .192, .096), .021)
    box(foot, black, (0, .05, -.084), (.193, .31, .038), .012)
export(actor, 'operator')
sword.location = (.72, 0, .48)
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'art' / 'Arena.blend'), compress=True)
