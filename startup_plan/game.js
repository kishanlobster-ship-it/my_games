// Core Game Variables
let scene, camera, renderer;
let player, playerGroup;
let grounds = []; 
let obstacles = [];
let coins = [];
let scenery = []; // Side objects for speed effect
let particleSystem;
let asteroidGroup;
let rollingBall;

// Game Constants & State
const SPEED_INITIAL = 0.4; // Start much faster
const SPEED_MAX = 1.3; // Much higher top speed limit
let gameSpeed = SPEED_INITIAL;
const LANE_WIDTH = 3;
let targetLane = 0; 
let isGameOver = false;
let isPaused = false;

// Scoring State
let score = 0;
let lastDisplayedScore = -1;
let coinCount = 0;
let lastDisplayedCoinCount = -1;
let highScore = localStorage.getItem('highScore') || 0;

// Reusable physics bounding boxes (GC Optimization to fix lag)
const playerBox = new THREE.Box3();
const itemBox = new THREE.Box3();

// Spawning Variables
let spawnTimer = 0;
let coinSpawnTimer = 0;
let scenerySpawnTimer = 0;
const SPAWN_INTERVAL_INITIAL = 60;
const COIN_SPAWN_INTERVAL = 40;
const SCENERY_SPAWN_INTERVAL = 15;

// Physics Constants (Floatier, longer jumps requested by user)
const JUMP_FORCE = 0.21;
const GRAVITY = 0.0055;
let verticalVelocity = 0;

// Dynamic Environments State (Modes per 500m)
const modeColors = [
    new THREE.Color(0x090014), // 0: Deep Space Violet
    new THREE.Color(0x2a0005), // 1: Blood Moon Red
    new THREE.Color(0x00240d), // 2: Toxic Neon Green
    new THREE.Color(0x241100), // 3: Burnt Sun Orange
    new THREE.Color(0x001b2a), // 4: Deep Ocean Abyss
    new THREE.Color(0x1a0024)  // 5: Cyberpunk Purple
];
const currentStageColor = new THREE.Color(0x090014);
let currentStage = 0;
let isJumping = false;
let isSliding = false;
let slideTimer = 0;
const SLIDE_DURATION = 60;

// Input state
const input = { left: false, right: false, up: false, down: false };
let touchStartX = 0;
let touchStartY = 0;
const SWIPE_THRESHOLD = 15; // Increased sensitivity

function init() {
    const container = document.getElementById('game-container');
    
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090014); // Unique deep violet space
    scene.fog = new THREE.FogExp2(0x090014, 0.015); 

    // Unique Cyber-space Particles Tunnel
    const particleGeo = new THREE.BufferGeometry();
    const particleCount = 2000;
    const posArray = new Float32Array(particleCount * 3);
    for(let i = 0; i < particleCount; i++) {
        const i3 = i * 3;
        const radius = 15 + Math.random() * 35;
        const theta = Math.random() * Math.PI * 2;
        posArray[i3] = Math.cos(theta) * radius; // X
        posArray[i3+1] = Math.sin(theta) * radius; // Y
        posArray[i3+2] = (Math.random() - 0.5) * 300; // Z spread
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
    const particleMat = new THREE.PointsMaterial({
        size: 0.4,
        color: 0x00ffff,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending
    });
    particleSystem = new THREE.Points(particleGeo, particleMat);
    scene.add(particleSystem);

    // Deep Background Asteroid Field
    asteroidGroup = new THREE.Group();
    
    const astMat = new THREE.MeshLambertMaterial({ 
        color: 0x444455, // Dark rocky slate
        emissive: 0x050510,
        roughness: 0.9, 
        metalness: 0.2,
        fog: false // Forces rendering beyond deadly fog range
    });
    
    for (let i = 0; i < 40; i++) {
        // Low-poly shapes make excellent stylized rocks when skewed
        const astGeo = new THREE.IcosahedronGeometry(Math.random() * 100 + 40, 0); 
        const asteroid = new THREE.Mesh(astGeo, astMat);
        
        // Randomly squash and stretch bounds
        asteroid.scale.set(
            1 + Math.random() * 0.8,
            1 + Math.random() * 0.8,
            1 + Math.random() * 0.8
        );
        
        // Push deeply into background 2000-4500 units away
        asteroid.position.set(
            (Math.random() - 0.5) * 8000, 
            (Math.random() - 0.2) * 4000, 
            -(2000 + Math.random() * 2500) 
        );
        
        // Save unique tumble physics
        asteroid.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        asteroid.userData = {
            rotX: (Math.random() - 0.5) * 0.005,
            rotY: (Math.random() - 0.5) * 0.005,
            rotZ: (Math.random() - 0.5) * 0.005
        };
        
        asteroidGroup.add(asteroid);
    }
    scene.add(asteroidGroup);

    // Keep rendering distance to 5000 so deep rocks remain visible
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 5000);
    camera.position.set(0, 5, 8);
    camera.lookAt(0, 0, -10);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Dynamic Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(20, 50, 20);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 1024;
    directionalLight.shadow.mapSize.height = 1024;
    scene.add(directionalLight);

    createLevel();
    createPlayer();
    setupInputListeners();
    animate();
}

function createLevel() {
    const segmentLength = 100;
    for (let i = 0; i < 3; i++) {
        // Ground group to hold road + lines
        const groundGroup = new THREE.Group();
        
        const groundGeometry = new THREE.PlaneGeometry(30, segmentLength); 
        const groundMaterial = new THREE.MeshStandardMaterial({ 
            color: 0x020205, // Pitch black asphalt
            roughness: 0.2, // Reflective surface
            metalness: 0.8
        });
        
        const ground = new THREE.Mesh(groundGeometry, groundMaterial);
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        groundGroup.add(ground);

        // Neon Lane Markings 
        for (let j = -1; j <= 1; j += 2) {
            const laneMarkingGeo = new THREE.PlaneGeometry(0.1, segmentLength);
            const laneMarkingMat = new THREE.MeshBasicMaterial({ color: 0x00ffff }); // Cyan glowing lines
            const laneMarking = new THREE.Mesh(laneMarkingGeo, laneMarkingMat);
            laneMarking.rotation.x = -Math.PI / 2;
            laneMarking.position.set(j * 1.5, 0.01, 0);
            groundGroup.add(laneMarking);
        }
        
        // Outer Neon Borders
        for (let j = -1; j <= 1; j += 2) {
            const borderGeo = new THREE.PlaneGeometry(0.3, segmentLength);
            const borderMat = new THREE.MeshBasicMaterial({ color: 0xff0055 }); // Pink outer bounds
            const border = new THREE.Mesh(borderGeo, borderMat);
            border.rotation.x = -Math.PI / 2;
            border.position.set(j * 4.5, 0.01, 0);
            groundGroup.add(border);
        }

        // Colorful Light Tiles Grid
        const tileColors = [0xff0055, 0x00ffff, 0x00ff99, 0xffff00, 0xaa00ff];
        const rows = 20; // Number of rows per segment
        for(let r = 0; r < rows; r++) {
            const zPos = (segmentLength / 2) - (r * (segmentLength / rows)) - (segmentLength / rows) / 2;
            for(let l = -1; l <= 1; l++) {
                // 30% chance for a lit tile to appear
                if(Math.random() > 0.7) {
                     const tileColor = tileColors[Math.floor(Math.random() * tileColors.length)];
                     const tileGeo = new THREE.PlaneGeometry(LANE_WIDTH - 0.2, (segmentLength / rows) - 0.5);
                     const tileMat = new THREE.MeshStandardMaterial({ 
                         color: tileColor, 
                         emissive: tileColor, 
                         emissiveIntensity: 0.8,
                         transparent: true,
                         opacity: 0.9
                     });
                     const tile = new THREE.Mesh(tileGeo, tileMat);
                     tile.rotation.x = -Math.PI / 2;
                     tile.position.set(l * LANE_WIDTH, 0.02, zPos);
                     groundGroup.add(tile);
                }
            }
        }

        groundGroup.position.z = -i * segmentLength;
        scene.add(groundGroup);
        grounds.push(groundGroup);
    }
}

function createPlayer() {
    playerGroup = new THREE.Group();
    player = new THREE.Group(); 
    
    // Colorful Geometric Ball
    const ballGeo = new THREE.IcosahedronGeometry(0.6, 2); 
    const ballMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.2,
        metalness: 0.8,
        flatShading: true
    });
    rollingBall = new THREE.Mesh(ballGeo, ballMat);
    rollingBall.position.y = -0.15; // Bottom rests perfectly at -0.75 (floor level)
    rollingBall.castShadow = true;
    player.add(rollingBall);

    // Glowing neon wireframe cage over the ball
    const wireMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true });
    const wireBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 2), wireMat);
    rollingBall.add(wireBall); 

    playerGroup.add(player);

    const playerLight = new THREE.PointLight(0xffffff, 1.0, 15);
    playerLight.position.set(0, 1.5, 0); 
    playerGroup.add(playerLight);
    
    // Store reference inside rollingBall so we can color-shift the light and wireframe
    rollingBall.userData.light = playerLight;
    rollingBall.userData.wire = wireMat;

    playerGroup.position.set(0, 0.75, 0); 
    scene.add(playerGroup);
}

function spawnScenery() {
    const side = Math.random() > 0.5 ? 1 : -1;
    const xPos = side * (8 + Math.random() * 5);
    const zPos = playerGroup.position.z - 80;
    
    const height = 4 + Math.random() * 8;
    const geometry = new THREE.BoxGeometry(1, height, 1);
    
    // Dynamic wireframe neon buildings
    const isPink = Math.random() > 0.5;
    const material = new THREE.MeshStandardMaterial({ 
        color: 0x050505,
        emissive: isPink ? 0xff0055 : 0x00ffff,
        emissiveIntensity: 0.4,
        wireframe: true
    });
    
    const pillar = new THREE.Mesh(geometry, material);
    pillar.position.set(xPos, height / 2, zPos);
    pillar.castShadow = true;
    scene.add(pillar);
    scenery.push(pillar);
}

function spawnObstacle() {
    const type = Math.random() > 0.5 ? 'jump' : 'slide';
    const lane = Math.floor(Math.random() * 3) - 1; 

    const obstacleGroup = new THREE.Group();

    if (type === 'jump') {
        // Alien (Jump Obstacle) - Runs in the way
        const alienColor = 0x33ff33;
        const bodyGeo = new THREE.CylinderGeometry(0.3, 0.3, 1.0, 16);
        const alienMat = new THREE.MeshStandardMaterial({ 
            color: alienColor, 
            emissive: 0x004400,
            emissiveIntensity: 0.5
        });
        const body = new THREE.Mesh(bodyGeo, alienMat);
        body.position.y = 0.5;
        body.castShadow = true;
        
        const headGeo = new THREE.SphereGeometry(0.4, 16, 16);
        const head = new THREE.Mesh(headGeo, alienMat);
        head.position.y = 1.2;
        head.castShadow = true;

        const eyeGeo = new THREE.SphereGeometry(0.1, 8, 8);
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
        const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
        eyeL.position.set(-0.15, 1.25, 0.35);
        const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
        eyeR.position.set(0.15, 1.25, 0.35);

        obstacleGroup.add(body, head, eyeL, eyeR);
        obstacleGroup.position.set(lane * LANE_WIDTH, 0, playerGroup.position.z - 80);
    } else {
        // Spaceship / UFO (Slide Obstacle) - Hovers above
        const ufoMat = new THREE.MeshStandardMaterial({ 
            color: 0x888888, 
            metalness: 0.9, 
            roughness: 0.2 
        });
        const discGeo = new THREE.CylinderGeometry(1.2, 1.2, 0.4, 32);
        const disc = new THREE.Mesh(discGeo, ufoMat);
        disc.position.y = 2.4;
        disc.castShadow = true;

        const domeGeo = new THREE.SphereGeometry(0.8, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2);
        const domeMat = new THREE.MeshStandardMaterial({
            color: 0x00ffff,
            emissive: 0x00ffff,
            transparent: true,
            opacity: 0.6
        });
        const dome = new THREE.Mesh(domeGeo, domeMat);
        dome.position.y = 2.6;
        
        // Tractor beam column
        const beamGeo = new THREE.CylinderGeometry(0.6, 1.2, 1.8, 16, 1, true);
        const beamMat = new THREE.MeshBasicMaterial({
            color: 0x00ffff,
            transparent: true,
            opacity: 0.2,
            side: THREE.DoubleSide
        });
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.y = 1.3;

        obstacleGroup.add(disc, dome, beam);
        obstacleGroup.position.set(lane * LANE_WIDTH, 0, playerGroup.position.z - 80);
    }

    obstacleGroup.userData = { type: type, lane: lane };
    scene.add(obstacleGroup);
    obstacles.push(obstacleGroup);
}

function spawnCoin() {
    const lane = Math.floor(Math.random() * 3) - 1;
    // Unique Diamond Shape
    const geometry = new THREE.OctahedronGeometry(0.5, 0); 
    const material = new THREE.MeshStandardMaterial({ 
        color: 0x00ff99, // Holographic Emerald
        emissive: 0x00ffaa,
        emissiveIntensity: 0.9,
        wireframe: true // Unique holographic wireframe look
    });
    const coin = new THREE.Mesh(geometry, material);
    coin.rotation.x = Math.PI / 2;
    coin.position.set(lane * LANE_WIDTH, 1, playerGroup.position.z - 60);
    coin.castShadow = true;
    scene.add(coin);
    coins.push(coin);
}

function resetGame() {
    isGameOver = false;
    isPaused = false;
    document.getElementById('pause-screen').style.display = 'none';
    gameSpeed = SPEED_INITIAL;
    targetLane = 0;
    score = 0;
    coinCount = 0;
    lastDisplayedScore = -1;
    lastDisplayedCoinCount = -1;
    playerGroup.position.set(0, 0.75, 0);
    player.scale.y = 1.0;
    player.position.y = 0; // Relative Y reset
    camera.position.set(0, 5, 8); // Reset camera to fix stability
    isJumping = false;
    isSliding = false;
    
    // Reset stage background
    currentStage = 0;
    currentStageColor.set(modeColors[0]);
    scene.background.copy(currentStageColor);
    scene.fog.color.copy(currentStageColor);

    document.getElementById('game-over-screen').style.display = 'none';
    updateHUD();

    [obstacles, coins, scenery].forEach(container => {
        container.forEach(item => scene.remove(item));
        container.length = 0;
    });
    spawnTimer = 0;
    coinSpawnTimer = 0;
    scenerySpawnTimer = 0;
}

function updateHUD() {
    if (score !== lastDisplayedScore) {
        document.getElementById('score-display').innerText = `DISTANCE: ${score} m`;
        lastDisplayedScore = score;
    }
    if (coinCount !== lastDisplayedCoinCount) {
        document.getElementById('coin-display').innerText = `COINS: ${coinCount}`;
        lastDisplayedCoinCount = coinCount;
    }
}

// --- Input Handling ---

function togglePause() {
    isPaused = !isPaused;
    if (isPaused) {
        document.getElementById('pause-screen').style.display = 'flex';
    } else {
        document.getElementById('pause-screen').style.display = 'none';
        input.left = false; input.right = false; input.up = false; input.down = false;
    }
}

function setupInputListeners() {
    document.getElementById('pause-btn').addEventListener('click', () => { if (!isGameOver) togglePause(); });
    document.getElementById('pause-screen').addEventListener('click', () => { if (isPaused) togglePause(); });

    window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape' || e.code === 'KeyP') { if (!isGameOver) togglePause(); return; }
        if (isGameOver) { resetGame(); return; }
        if (!isPaused) handleKeyDown(e.code);
    });

    const gameContainer = document.getElementById('game-container');
    gameContainer.addEventListener('touchstart', (e) => {
        if (isPaused) return;
        if (isGameOver) { resetGame(); return; }
        touchStartX = e.changedTouches[0].screenX;
        touchStartY = e.changedTouches[0].screenY;
    }, { passive: false });

    gameContainer.addEventListener('touchend', (e) => {
        if (!isPaused) handleSwipe(e.changedTouches[0].screenX, e.changedTouches[0].screenY);
    }, { passive: false });
    gameContainer.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
}

function handleKeyDown(code) {
    if (code === 'ArrowUp') input.up = true;
    else if (code === 'ArrowDown') input.down = true;
    else if (code === 'ArrowLeft') input.left = true;
    else if (code === 'ArrowRight') input.right = true;
}

function handleSwipe(touchEndX, touchEndY) {
    const deltaX = touchEndX - touchStartX;
    const deltaY = touchEndY - touchStartY;
    if (Math.abs(deltaX) > SWIPE_THRESHOLD || Math.abs(deltaY) > SWIPE_THRESHOLD) {
        if (Math.abs(deltaX) > Math.abs(deltaY)) {
            if (deltaX > 0) input.right = true;
            else input.left = true;
        } else {
            if (deltaY > 0) input.down = true;
            else input.up = true;
        }
    }
}

// --- Window Resizing ---

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// --- Main Game Loop ---

function animate() {
    requestAnimationFrame(animate);

    if (!isGameOver && !isPaused) {
        // 1. Handle Movement
        playerGroup.position.z -= gameSpeed;
        if (gameSpeed < SPEED_MAX) {
            gameSpeed += 0.00005; // Steadily increasing difficulty
        }
        score = Math.floor(Math.abs(playerGroup.position.z));
        updateHUD();

        // Dynamic Stage Transition (Colour full background modes per 500m)
        const targetStage = Math.floor(score / 500) % modeColors.length;
        if (currentStage !== targetStage) {
            currentStage = targetStage;
        }
        currentStageColor.lerp(modeColors[currentStage], 0.015);
        scene.background.copy(currentStageColor);
        scene.fog.color.copy(currentStageColor);

        if (input.left && targetLane > -1) { targetLane--; input.left = false; }
        if (input.right && targetLane < 1) { targetLane++; input.right = false; }

        const targetX = targetLane * LANE_WIDTH;
        playerGroup.position.x = THREE.MathUtils.lerp(playerGroup.position.x, targetX, 0.25); // Faster, smoother lane switching

        if (input.up && !isJumping && !isSliding) {
            isJumping = true; verticalVelocity = JUMP_FORCE; input.up = false;
        }
        if (isJumping) {
            playerGroup.position.y += verticalVelocity;
            verticalVelocity -= GRAVITY;
            if (playerGroup.position.y <= 0.75) { playerGroup.position.y = 0.75; isJumping = false; }
        }

        if (input.down && !isJumping && !isSliding) {
            isSliding = true; slideTimer = SLIDE_DURATION;
            player.scale.y = 0.5; player.position.y = -0.375; input.down = false;
        }
        if (isSliding) {
            slideTimer--;
            if (slideTimer <= 0) { isSliding = false; player.scale.y = 1.0; player.position.y = 0; }
        }

        // === BALL ROLLING ANIMATION ===
        if (rollingBall) {
            // Physically roll the ball forward on the track based on speed (Normal speed)
            rollingBall.rotation.x -= gameSpeed * 0.4; 
            
            // Dynamic colorful rainbow cycle (Slower transition)
            const hue = (Date.now() * 0.0003) % 1;
            rollingBall.material.color.setHSL(hue, 1, 0.5);
            rollingBall.userData.wire.color.setHSL((hue + 0.5) % 1, 1, 0.5); // Complimentary color wireframe
            rollingBall.userData.light.color.setHSL(hue, 1, 0.5); // Light shines the same color

            if (isJumping) {
                // Spin dynamically while jumping mid-air
                rollingBall.rotation.x -= gameSpeed * 0.75;
            }
        }

        // 2. Spawning (Difficulty Scaled)
        spawnTimer++;
        const currentSpawnInterval = Math.max(12, SPAWN_INTERVAL_INITIAL - Math.floor((gameSpeed - SPEED_INITIAL) * 150));
        
        if (spawnTimer >= currentSpawnInterval) {
            spawnObstacle(); spawnTimer = 0;
        }

        coinSpawnTimer++;
        if (coinSpawnTimer >= COIN_SPAWN_INTERVAL) {
            spawnCoin(); coinSpawnTimer = 0;
        }

        scenerySpawnTimer++;
        const scenerySpawnInterval = Math.max(5, SCENERY_SPAWN_INTERVAL - Math.floor((gameSpeed - SPEED_INITIAL) * 50));
        if (scenerySpawnTimer >= scenerySpawnInterval) {
            spawnScenery(); scenerySpawnTimer = 0;
        }

        // 3. Update & Clean Up
        checkCollisions();
        updateCoins();
        updateScenery();

        // 4. Ground Recycling
        grounds.forEach(g => { if (g.position.z > playerGroup.position.z + 100) g.position.z -= 300; });

        // Unique Background Animation
        if (particleSystem) {
            particleSystem.position.z = playerGroup.position.z; // Follow player
            particleSystem.rotation.z += 0.003; // Cyber-tunnel twist effect
        }

        if (asteroidGroup) {
            // Pin asteroid field purely to background relative depth so they don't get closer
            asteroidGroup.position.z = playerGroup.position.z; 
            
            // Slowly tumble the background rocks
            asteroidGroup.children.forEach(ast => {
                ast.rotation.x += ast.userData.rotX;
                ast.rotation.y += ast.userData.rotY;
                ast.rotation.z += ast.userData.rotZ;
            });
        }

        // 5. Camera Tracking
        // Smooth camera follow for a stable, cinematic screen effect
        camera.position.z = playerGroup.position.z + 8;
        camera.position.x = THREE.MathUtils.lerp(camera.position.x, playerGroup.position.x * 0.4, 0.1);
        camera.position.y = 5; // ensure stable Y
        camera.lookAt(playerGroup.position.x * 0.6, 2, playerGroup.position.z - 10);
    } else {
        // Controlled screen shake on game over without permanent random drift
        camera.position.x = (playerGroup.position.x * 0.4) + (Math.random() - 0.5) * 0.2;
        camera.position.y = 5 + (Math.random() - 0.5) * 0.2;
    }

    input.up = false; input.down = false; input.left = false; input.right = false;
    renderer.render(scene, camera);
}

function updateScenery() {
    for (let i = scenery.length - 1; i >= 0; i--) {
        const pillar = scenery[i];
        if (pillar.position.z > playerGroup.position.z + 20) {
            scene.remove(pillar); scenery.splice(i, 1);
        }
    }
}

function updateCoins() {
    playerBox.setFromObject(player);
    for (let i = coins.length - 1; i >= 0; i--) {
        const coin = coins[i];
        coin.rotation.z += 0.05;
        if (coin.position.z > playerGroup.position.z + 10) {
            scene.remove(coin); coins.splice(i, 1); continue;
        }
        itemBox.setFromObject(coin);
        if (playerBox.intersectsBox(itemBox)) {
            coinCount++;
            scene.remove(coin);
            coins.splice(i, 1);
            updateHUD();
            // Tiny feedback pop
            document.getElementById('coin-display').style.transform = 'scale(1.2)';
            setTimeout(() => document.getElementById('coin-display').style.transform = 'scale(1)', 100);
        }
    }
}

function checkCollisions() {
    playerBox.setFromObject(player);
    for (let i = obstacles.length - 1; i >= 0; i--) {
        const o = obstacles[i];
        if (o.position.z > playerGroup.position.z + 10) { scene.remove(o); obstacles.splice(i, 1); continue; }
        
        // ANIMATE OBSTACLES:
        if (o.userData.type === 'jump') {
            o.rotation.y = Math.sin(Date.now() * 0.01) * 0.5; // Look side to side
            o.position.x = (o.userData.lane * LANE_WIDTH) + Math.sin(Date.now() * 0.008) * 0.6; // Wiggle horizontally
        } else if (o.userData.type === 'slide') {
            o.rotation.y += 0.02; // Spin the entire UFO slowly
            o.position.y = Math.sin(Date.now() * 0.005) * 0.3; // Hover up and down slightly
        }

        itemBox.setFromObject(o);
        if (playerBox.intersectsBox(itemBox)) {
            if (o.userData.type === 'jump' && isJumping && playerGroup.position.y > 1.2) continue;
            if (o.userData.type === 'slide' && isSliding) continue;
            gameOver(); break;
        }
    }
}

function gameOver() {
    isGameOver = true;
    if (score > highScore) { highScore = score; localStorage.setItem('highScore', highScore); }
    document.getElementById('final-score').innerText = `SCORE: ${score} m`;
    document.getElementById('final-coins').innerText = `COINS: ${coinCount}`;
    document.getElementById('high-score').innerText = `BEST: ${highScore} m`;
    document.getElementById('game-over-screen').style.display = 'flex';
}

window.onload = init;
