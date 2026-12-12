// =====================================================
// MAZE ESCAPE 3D - Versi Diperbaiki
// =====================================================

// Cek apakah Three.js berhasil load
if (typeof THREE === 'undefined') {
  window.addEventListener('load', () => {
    const err = document.getElementById('errorMsg');
    if (err) {
      err.style.display = 'block';
      err.textContent = '❌ Three.js gagal dimuat. Periksa koneksi internet Anda!';
    }
  });
  throw new Error('Three.js tidak tersedia');
}

// ===== KONFIGURASI =====
const CELL_SIZE = 4;
const WALL_HEIGHT = 4;
const PLAYER_RADIUS = 0.4;
const PLAYER_SPEED = 0.08;
const MOUSE_SENSITIVITY = 0.002;
const KEYBOARD_ROT_SPEED = 0.03; // Kecepatan rotasi via keyboard

// ===== STATE GAME =====
let scene, camera, renderer;
let maze = [];
let mazeWidth = 5, mazeHeight = 5;
let currentLevel = 1;
let startTime = 0;
let doorPosition = { x: 0, z: 0 };
let doorMesh = null;
let doorLight = null;
let playerLight = null;
let isPlaying = false;
let isPointerLocked = false;

// Kontrol player
const keys = {};
let yaw = 0, pitch = 0;
let playerX = 0, playerZ = 0;

// ===== INISIALISASI THREE.JS =====
function initThreeJS() {
  try {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a1a);

    camera = new THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000);
    camera.position.y = 1.6;

    const canvas = document.getElementById('gameCanvas');
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth/window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    console.log('✅ Three.js berhasil diinisialisasi');
  } catch (err) {
    console.error('❌ Error init Three.js:', err);
    const errorMsg = document.getElementById('errorMsg');
    if (errorMsg) {
      errorMsg.style.display = 'block';
      errorMsg.textContent = '❌ Gagal memulai WebGL: ' + err.message;
    }
  }
}

// ===== TEKSTUR PROSEDURAL =====
function createWallTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4a3a2a';
  ctx.fillRect(0, 0, 256, 256);

  const brickW = 64, brickH = 32;
  for(let y = 0; y < 256; y += brickH) {
    const offset = (y/brickH) % 2 === 0 ? 0 : brickW/2;
    for(let x = -brickW; x < 256; x += brickW) {
      const shade = 60 + Math.random()*40;
      ctx.fillStyle = `rgb(${shade+40}, ${shade+20}, ${shade})`;
      ctx.fillRect(x + offset + 2, y + 2, brickW - 4, brickH - 4);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function createFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#2a2a3a';
  ctx.fillRect(0, 0, 256, 256);

  const tileSize = 64;
  for(let y = 0; y < 256; y += tileSize) {
    for(let x = 0; x < 256; x += tileSize) {
      const shade = 30 + Math.random()*30;
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade+20})`;
      ctx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
      ctx.strokeStyle = '#1a1a2a';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, tileSize, tileSize);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// ===== GENERATE LABIRIN =====
function generateMaze(width, height) {
  const grid = [];
  for(let y = 0; y < height; y++) {
    grid[y] = [];
    for(let x = 0; x < width; x++) {
      grid[y][x] = { visited: false, walls: [true, true, true, true] };
    }
  }

  const stack = [[0, 0]];
  grid[0][0].visited = true;

  while(stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const neighbors = [];
    const dirs = [
      [0, -1, 0, 2], [1, 0, 1, 3],
      [0, 1, 2, 0], [-1, 0, 3, 1]
    ];

    for(const [dx, dy, wall, opp] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if(nx >= 0 && nx < width && ny >= 0 && ny < height && !grid[ny][nx].visited) {
        neighbors.push([nx, ny, wall, opp]);
      }
    }

    if(neighbors.length > 0) {
      const [nx, ny, wall, opp] = neighbors[Math.floor(Math.random() * neighbors.length)];
      grid[cy][cx].walls[wall] = false;
      grid[ny][nx].walls[opp] = false;
      grid[ny][nx].visited = true;
      stack.push([nx, ny]);
    } else {
      stack.pop();
    }
  }

  return grid;
}

// ===== BANGUN LABIRIN 3D =====
function buildMaze3D() {
  const toRemove = [];
  scene.traverse(obj => {
    if(obj.userData && obj.userData.mazePart) toRemove.push(obj);
  });
  toRemove.forEach(obj => {
    if(obj.parent) obj.parent.remove(obj);
  });

  const wallTex = createWallTexture();
  const floorTex = createFloorTexture();
  floorTex.repeat.set(mazeWidth, mazeHeight);

  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x1a1a2a, roughness: 1.0 });

  // Lantai
  const floorGeo = new THREE.PlaneGeometry(mazeWidth * CELL_SIZE, mazeHeight * CELL_SIZE);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(mazeWidth * CELL_SIZE / 2, 0, mazeHeight * CELL_SIZE / 2);
  floor.receiveShadow = true;
  floor.userData.mazePart = true;
  scene.add(floor);

  // Langit-langit
  const ceil = new THREE.Mesh(floorGeo, ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(mazeWidth * CELL_SIZE / 2, WALL_HEIGHT, mazeHeight * CELL_SIZE / 2);
  ceil.userData.mazePart = true;
  scene.add(ceil);

  // Dinding
  const wallThickness = 0.3;
  for(let y = 0; y < mazeHeight; y++) {
    for(let x = 0; x < mazeWidth; x++) {
      const cell = maze[y][x];
      const cx = x * CELL_SIZE + CELL_SIZE / 2;
      const cz = y * CELL_SIZE + CELL_SIZE / 2;

      if(cell.walls[0]) {
        const geo = new THREE.BoxGeometry(CELL_SIZE + wallThickness, WALL_HEIGHT, wallThickness);
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.position.set(cx, WALL_HEIGHT/2, cz - CELL_SIZE/2);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.mazePart = true;
        scene.add(mesh);
      }
      if(cell.walls[3]) {
        const geo = new THREE.BoxGeometry(wallThickness, WALL_HEIGHT, CELL_SIZE + wallThickness);
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.position.set(cx - CELL_SIZE/2, WALL_HEIGHT/2, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.mazePart = true;
        scene.add(mesh);
      }
      if(y === mazeHeight - 1 && cell.walls[2]) {
        const geo = new THREE.BoxGeometry(CELL_SIZE + wallThickness, WALL_HEIGHT, wallThickness);
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.position.set(cx, WALL_HEIGHT/2, cz + CELL_SIZE/2);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.mazePart = true;
        scene.add(mesh);
      }
      if(x === mazeWidth - 1 && cell.walls[1]) {
        const geo = new THREE.BoxGeometry(wallThickness, WALL_HEIGHT, CELL_SIZE + wallThickness);
        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.position.set(cx + CELL_SIZE/2, WALL_HEIGHT/2, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.mazePart = true;
        scene.add(mesh);
      }
    }
  }
}

// ===== TEMUKAN PINTU =====
function findDoorPosition() {
  const dist = Array.from({length: mazeHeight}, () => Array(mazeWidth).fill(-1));
  const queue = [[0, 0]];
  dist[0][0] = 0;

  while(queue.length > 0) {
    const [cx, cy] = queue.shift();
    const cell = maze[cy][cx];
    const dirs = [[0, -1, 0], [1, 0, 1], [0, 1, 2], [-1, 0, 3]];
    for(const [dx, dy, wall] of dirs) {
      if(!cell.walls[wall]) {
        const nx = cx + dx, ny = cy + dy;
        if(nx >= 0 && nx < mazeWidth && ny >= 0 && ny < mazeHeight && dist[ny][nx] === -1) {
          dist[ny][nx] = dist[cy][cx] + 1;
          queue.push([nx, ny]);
        }
      }
    }
  }

  let best = { x: 0, y: 0, d: 0 };
  for(let y = 0; y < mazeHeight; y++) {
    for(let x = 0; x < mazeWidth; x++) {
      const openWalls = maze[y][x].walls.filter(w => !w).length;
      if(openWalls === 1 && dist[y][x] > best.d) {
        best = { x, y, d: dist[y][x] };
      }
    }
  }

  if(best.d === 0) {
    for(let y = 0; y < mazeHeight; y++) {
      for(let x = 0; x < mazeWidth; x++) {
        if(dist[y][x] > best.d) best = { x, y, d: dist[y][x] };
      }
    }
  }

  return {
    x: best.x * CELL_SIZE + CELL_SIZE / 2,
    z: best.y * CELL_SIZE + CELL_SIZE / 2
  };
}

// ===== BUAT PINTU =====
function createDoor() {
  if(doorMesh) scene.remove(doorMesh);
  if(doorLight) scene.remove(doorLight);

  const pos = findDoorPosition();
  doorPosition = pos;

  const doorGroup = new THREE.Group();

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.8, roughness: 0.2 });

  const pillarGeo = new THREE.BoxGeometry(0.3, WALL_HEIGHT, 0.3);
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-0.85, WALL_HEIGHT/2, 0);
  doorGroup.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
  rightPillar.position.set(0.85, WALL_HEIGHT/2, 0);
  doorGroup.add(rightPillar);

  const topGeo = new THREE.BoxGeometry(2, 0.3, 0.3);
  const top = new THREE.Mesh(topGeo, pillarMat);
  top.position.set(0, WALL_HEIGHT - 0.15, 0);
  doorGroup.add(top);

  const doorGeo = new THREE.PlaneGeometry(1.4, WALL_HEIGHT - 0.5);
  const doorMat = new THREE.MeshBasicMaterial({
    color: 0xffd700,
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide
  });
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, WALL_HEIGHT/2 - 0.1, 0);
  doorGroup.add(door);

  doorGroup.position.set(pos.x, 0, pos.z);
  doorGroup.userData.mazePart = true;
  scene.add(doorGroup);
  doorMesh = doorGroup;

  const lightIntensity = Math.max(0.5, 3 - currentLevel * 0.3);
  const lightDistance = Math.max(5, 20 - currentLevel * 1.5);
  doorLight = new THREE.PointLight(0xffd700, lightIntensity, lightDistance);
  doorLight.position.set(pos.x, 2, pos.z);
  doorLight.userData.mazePart = true;
  scene.add(doorLight);
}

// ===== PENCAHAYAAN =====
function setupLighting() {
  const toRemove = [];
  scene.traverse(obj => {
    if(obj.isLight) toRemove.push(obj);
  });
  toRemove.forEach(obj => scene.remove(obj));

  const ambientIntensity = Math.max(0.05, 0.3 - currentLevel * 0.03);
  const ambient = new THREE.AmbientLight(0x404060, ambientIntensity);
  scene.add(ambient);

  const playerIntensity = Math.max(0.5, 1.5 - currentLevel * 0.1);
  const playerDistance = Math.max(8, 25 - currentLevel * 1.5);
  playerLight = new THREE.PointLight(0xffffee, playerIntensity, playerDistance);
  playerLight.position.set(0, 1.6, 0);
  playerLight.castShadow = true;
  scene.add(playerLight);

  const fogNear = Math.max(3, 15 - currentLevel * 1.2);
  const fogFar = Math.max(10, 40 - currentLevel * 3);
  scene.fog = new THREE.Fog(0x0a0a1a, fogNear, fogFar);
}

// ===== COLLISION =====
function checkCollision(newX, newZ) {
  const offsets = [
    [PLAYER_RADIUS, PLAYER_RADIUS],
    [PLAYER_RADIUS, -PLAYER_RADIUS],
    [-PLAYER_RADIUS, PLAYER_RADIUS],
    [-PLAYER_RADIUS, -PLAYER_RADIUS]
  ];

  for(const [ox, oz] of offsets) {
    const px = newX + ox;
    const pz = newZ + oz;

    if(px < 0 || px > mazeWidth * CELL_SIZE || pz < 0 || pz > mazeHeight * CELL_SIZE) {
      return true;
    }

    const cellX = Math.floor(px / CELL_SIZE);
    const cellZ = Math.floor(pz / CELL_SIZE);

    if(cellX < 0 || cellX >= mazeWidth || cellZ < 0 || cellZ >= mazeHeight) continue;

    const cell = maze[cellZ][cellX];
    const localX = px - cellX * CELL_SIZE;
    const localZ = pz - cellZ * CELL_SIZE;
    const wallT = 0.15;

    if(cell.walls[0] && localZ < wallT) return true;
    if(cell.walls[2] && localZ > CELL_SIZE - wallT) return true;
    if(cell.walls[3] && localX < wallT) return true;
    if(cell.walls[1] && localX > CELL_SIZE - wallT) return true;
  }

  return false;
}

// ===== UPDATE PLAYER =====
function updatePlayer() {
  if(!isPlaying) return;

  // ===== ROTASI KAMERA VIA KEYBOARD (FALLBACK) =====
  if(keys['q'] || keys['Q']) yaw += KEYBOARD_ROT_SPEED;
  if(keys['e'] || keys['E']) yaw -= KEYBOARD_ROT_SPEED;
  if(keys['r'] || keys['R']) pitch += KEYBOARD_ROT_SPEED * 0.7;
  if(keys['f'] || keys['F']) pitch -= KEYBOARD_ROT_SPEED * 0.7;
  pitch = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, pitch));

  // ===== GERAK =====
  let moveX = 0, moveZ = 0;
  const forward = { x: Math.sin(yaw), z: Math.cos(yaw) };
  const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };

  if(keys['w'] || keys['W'] || keys['ArrowUp']) { moveX += forward.x; moveZ += forward.z; }
  if(keys['s'] || keys['S'] || keys['ArrowDown']) { moveX -= forward.x; moveZ -= forward.z; }
  if(keys['a'] || keys['A'] || keys['ArrowLeft']) { moveX -= right.x; moveZ -= right.z; }
  if(keys['d'] || keys['D'] || keys['ArrowRight']) { moveX += right.x; moveZ += right.z; }

  const len = Math.hypot(moveX, moveZ);
  if(len > 0) {
    moveX = (moveX / len) * PLAYER_SPEED;
    moveZ = (moveZ / len) * PLAYER_SPEED;
  }

  const newX = playerX + moveX;
  const newZ = playerZ + moveZ;

  if(!checkCollision(newX, playerZ)) playerX = newX;
  if(!checkCollision(playerX, newZ)) playerZ = newZ;

  // Update kamera
  camera.position.x = playerX;
  camera.position.z = playerZ;
  camera.rotation.order = 'YXZ';
  camera.rotation.y = -yaw;
  camera.rotation.x = pitch;

  if(playerLight) {
    playerLight.position.set(playerX, 1.6, playerZ);
  }

  // Cek pintu
  const distToDoor = Math.hypot(playerX - doorPosition.x, playerZ - doorPosition.z);
  if(distToDoor < 1.2) {
    levelComplete();
  }

  updateCompass();
}

// ===== KOMPAS =====
function updateCompass() {
  const dx = doorPosition.x - playerX;
  const dz = doorPosition.z - playerZ;
  const angleToDoor = Math.atan2(dx, dz);
  const relativeAngle = angleToDoor - yaw;

  const arrow = document.getElementById('compassArrow');
  if(arrow) arrow.style.transform = `rotate(${-relativeAngle}rad)`;

  const dist = Math.hypot(dx, dz);
  const text = document.getElementById('compassText');
  if(text) text.textContent = `Pintu: ${dist.toFixed(1)}m`;
}

// ===== LEVEL COMPLETE =====
function levelComplete() {
  isPlaying = false;
  if(document.pointerLockElement) document.exitPointerLock();

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  document.getElementById('completeTime').textContent = elapsed;

  const nextSize = 5 + currentLevel * 2;
  document.getElementById('nextLevelInfo').textContent =
    `Level ${currentLevel + 1}: Labirin ${nextSize}×${nextSize}`;

  document.getElementById('levelComplete').style.display = 'flex';
  document.getElementById('crosshair').style.display = 'none';
  document.getElementById('compass').style.display = 'none';
}

// ===== MULAI LEVEL =====
function startLevel(level) {
  currentLevel = level;
  mazeWidth = 5 + (level - 1) * 2;
  mazeHeight = mazeWidth;

  maze = generateMaze(mazeWidth, mazeHeight);
  buildMaze3D();
  createDoor();
  setupLighting();

  playerX = CELL_SIZE / 2;
  playerZ = CELL_SIZE / 2;
  yaw = 0;
  pitch = 0;

  document.getElementById('levelNum').textContent = level;
  document.getElementById('sizeNum').textContent = `${mazeWidth}×${mazeHeight}`;
  startTime = Date.now();

  isPlaying = true;
  console.log(`✅ Level ${level} dimulai (${mazeWidth}x${mazeHeight})`);
}

// ===== TIMER =====
function updateTimer() {
  if(isPlaying) {
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const el = document.getElementById('timeNum');
    if(el) el.textContent = elapsed;
  }
}

// ===== ANIMASI PINTU =====
function animateDoor() {
  if(doorMesh && doorMesh.children) {
    const t = Date.now() * 0.002;
    doorMesh.children.forEach((child, i) => {
      if(child.material && child.material.transparent && i >= 3) {
        child.material.opacity = 0.5 + Math.sin(t + i) * 0.3;
      }
    });
  }
  if(doorLight) {
    const baseIntensity = Math.max(0.5, 3 - currentLevel * 0.3);
    doorLight.intensity = baseIntensity * (0.8 + Math.sin(Date.now() * 0.004) * 0.2);
  }
}

// ===== GAME LOOP =====
function animate() {
  requestAnimationFrame(animate);
  try {
    updatePlayer();
    updateTimer();
    animateDoor();
    if(renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  } catch(err) {
    console.error('Error di game loop:', err);
  }
}

// ===== INPUT HANDLING =====
document.addEventListener('keydown', e => {
  keys[e.key] = true;
  // Cegah scroll dengan arrow keys
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) {
    e.preventDefault();
  }
});

document.addEventListener('keyup', e => {
  keys[e.key] = false;
});

document.addEventListener('mousemove', e => {
  if(!isPointerLocked || !isPlaying) return;
  yaw -= e.movementX * MOUSE_SENSITIVITY;
  pitch -= e.movementY * MOUSE_SENSITIVITY;
  pitch = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, pitch));
});

document.addEventListener('pointerlockchange', () => {
  isPointerLocked = document.pointerLockElement === document.getElementById('gameCanvas');
  console.log('Pointer lock:', isPointerLocked ? 'AKTIF' : 'NONAKTIF (pakai Q/E/R/F untuk rotasi)');
});

// ===== TOMBOL START =====
document.getElementById('startBtn').addEventListener('click', () => {
  console.log('🎮 Tombol start diklik');

  // Cek Three.js
  if(typeof THREE === 'undefined') {
    document.getElementById('errorMsg').style.display = 'block';
    document.getElementById('errorMsg').textContent = '❌ Three.js belum termuat!';
    return;
  }

  try {
    document.getElementById('menu').style.display = 'none';
    document.getElementById('hud').style.display = 'flex';
    document.getElementById('crosshair').style.display = 'block';
    document.getElementById('compass').style.display = 'block';

    startLevel(1);

    // Coba pointer lock (boleh gagal, game tetap jalan)
    const canvas = document.getElementById('gameCanvas');
    try {
      canvas.requestPointerLock();
    } catch(e) {
      console.log('Pointer lock tidak tersedia, pakai keyboard Q/E/R/F');
    }
  } catch(err) {
    console.error('Error saat start:', err);
    document.getElementById('errorMsg').style.display = 'block';
    document.getElementById('errorMsg').textContent = '❌ Error: ' + err.message;
  }
});

// Klik canvas untuk aktifkan pointer lock
document.getElementById('gameCanvas').addEventListener('click', () => {
  if(isPlaying && !isPointerLocked) {
    try {
      document.getElementById('gameCanvas').requestPointerLock();
    } catch(e) {
      console.log('Pointer lock ditolak');
    }
  }
});

document.getElementById('nextBtn').addEventListener('click', () => {
  document.getElementById('levelComplete').style.display = 'none';
  document.getElementById('crosshair').style.display = 'block';
  document.getElementById('compass').style.display = 'block';
  startLevel(currentLevel + 1);
  try {
    document.getElementById('gameCanvas').requestPointerLock();
  } catch(e) {}
});

// ===== INIT =====
window.addEventListener('load', () => {
  console.log('🚀 Game dimulai...');
  initThreeJS();
  animate();
});