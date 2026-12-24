import * as THREE from 'three'
import raw from './data/map.json'
import { createMap } from './world/map.js'
import { createSky, createDay } from './world/sky.js'
import { createGround } from './world/ground.js'
import { createCity } from './world/city.js'
import { createTrees, createLamps, createSigns, createTowers } from './world/props.js'
import { createLandmarks } from './world/landmarks.js'
import { makeNoise, makeLampMap, shared } from './render/surface.js'
import { createPost } from './render/post.js'

const canvas = document.getElementById('view')
document.body.style.cssText = 'margin:0;overflow:hidden;background:#111'; canvas.style.cssText = 'width:100vw;height:100vh;display:block'
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false
const T0 = performance.now(), map = createMap(raw), scene = new THREE.Scene()
scene.fog = new THREE.FogExp2('#999', .00026)
makeNoise(); makeLampMap(map)
const sky = createSky(), marks = createLandmarks(map), city = createCity(map), trees = createTrees(map)
scene.add(sky, createGround(map), city.group, marks.group, trees.group, createLamps(map), createTowers(map), createSigns(map, marks.signs))
const day = createDay(scene, sky), post = createPost(renderer), camera = new THREE.PerspectiveCamera(62, 1, .3, 9000)
console.log('мир собран за', Math.round(performance.now() - T0), 'мс')
function size() { const r = Math.min(devicePixelRatio, 1.25); renderer.setPixelRatio(1); renderer.setSize(innerWidth * r, innerHeight * r, false); post.size(Math.floor(innerWidth * r), Math.floor(innerHeight * r)); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); shared.uHeight.value = innerHeight * r / 2 / Math.tan(camera.fov * Math.PI / 360) }
size(); addEventListener('resize', size)
const draw = () => { renderer.info.reset(); day.follow(camera.position, 170); trees.update(camera.position); city.update(camera.position); post.render(scene, camera, day.exposure) }
window.__game = { THREE, map, scene, camera, day, renderer, shared, post, look(x, y, z, tx, ty, tz, hour) { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); if (hour !== undefined) day.set(hour); draw(); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles } } }
__game.look(-150, 45, 420, -300, 5, 180, 10)
