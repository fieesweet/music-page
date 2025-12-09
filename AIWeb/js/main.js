/**
 * 音律空间 - Audio Dimension v2.0
 * 音乐可视化 + 创意个人主页
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { THEMES, STARFIELD_SHADER, FLUID_SHADER, NOISE_SHADER } from './themes.js';

// ==================== 全局变量 ====================
let scene, camera, renderer, composer;
let particles, waveform, barMesh, circularMesh;
let particleGeometry, particleMaterial;
let audioContext, analyser, audioSource, frequencyData, timeData;
let isPlaying = false, isMicActive = false;
let currentMode = 'particles';
let currentTheme = 'neon';
let currentBackground = 'stars';
let mouseX = 0, mouseY = 0;
let targetMouseX = 0, targetMouseY = 0;
let clock;
let bloomPass;
let backgroundPlane, backgroundMaterial;
let beatDetector = { lastBeat: 0, threshold: 0.7, sensitivity: 1.0 };

// 配置参数
const CONFIG = {
    particleCount: 5000,
    particleSize: 3,
    cameraDistance: 500,
    audioSensitivity: 1.5,
    smoothing: 0.8,
    bloomEnabled: true,
    colors: THEMES.neon.colors
};

// ==================== 初始化 ====================
document.addEventListener('DOMContentLoaded', init);

function init() {
    initThree();
    initBackground();
    initParticles();
    initVisualizations();
    initPostProcessing();
    initAudio();
    initEventListeners();
    initSettings();
    initCursor();

    // 应用初始主题
    applyTheme('neon');
    document.body.setAttribute('data-theme', 'neon');

    // 隐藏加载动画
    setTimeout(() => {
        document.getElementById('loader').classList.add('hidden');
    }, 1500);

    // 开始动画循环
    clock = new THREE.Clock();
    animate();
}

// ==================== Three.js 场景 ====================
function initThree() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.0008);

    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 1, 2000);
    camera.position.z = CONFIG.cameraDistance;

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(CONFIG.colors.fog, 1);
    container.appendChild(renderer.domElement);

    window.addEventListener('resize', onWindowResize);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
}

// ==================== 背景着色器 ====================
function initBackground() {
    const bgGeometry = new THREE.PlaneGeometry(2000, 2000);
    backgroundMaterial = new THREE.ShaderMaterial({
        uniforms: {
            time: { value: 0 },
            color1: { value: new THREE.Color(CONFIG.colors.primary) },
            color2: { value: new THREE.Color(CONFIG.colors.secondary) }
        },
        ...STARFIELD_SHADER,
        transparent: true,
        depthWrite: false
    });

    backgroundPlane = new THREE.Mesh(bgGeometry, backgroundMaterial);
    backgroundPlane.position.z = -500;
    scene.add(backgroundPlane);
}

function switchBackground(bgType) {
    currentBackground = bgType;
    if (bgType === 'none') {
        backgroundPlane.visible = false;
        return;
    }

    backgroundPlane.visible = true;
    const shaders = {
        stars: STARFIELD_SHADER,
        fluid: FLUID_SHADER,
        noise: NOISE_SHADER
    };

    const shader = shaders[bgType];
    if (shader) {
        backgroundMaterial.vertexShader = shader.vertexShader;
        backgroundMaterial.fragmentShader = shader.fragmentShader;
        backgroundMaterial.needsUpdate = true;
    }
}

// ==================== 粒子系统 ====================
function initParticles() {
    particleGeometry = new THREE.BufferGeometry();

    const positions = new Float32Array(CONFIG.particleCount * 3);
    const colors = new Float32Array(CONFIG.particleCount * 3);
    const sizes = new Float32Array(CONFIG.particleCount);
    const randoms = new Float32Array(CONFIG.particleCount);

    const color1 = new THREE.Color(CONFIG.colors.primary);
    const color2 = new THREE.Color(CONFIG.colors.secondary);

    for (let i = 0; i < CONFIG.particleCount; i++) {
        const radius = 200 + Math.random() * 300;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);

        positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = radius * Math.cos(phi);

        const mixRatio = Math.random();
        const mixedColor = color1.clone().lerp(color2, mixRatio);
        colors[i * 3] = mixedColor.r;
        colors[i * 3 + 1] = mixedColor.g;
        colors[i * 3 + 2] = mixedColor.b;

        sizes[i] = Math.random() * CONFIG.particleSize + 1;
        randoms[i] = Math.random();
    }

    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    particleGeometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    particleGeometry.setAttribute('random', new THREE.BufferAttribute(randoms, 1));

    particleMaterial = new THREE.ShaderMaterial({
        uniforms: {
            time: { value: 0 },
            audioLevel: { value: 0 },
            bassLevel: { value: 0 },
            highLevel: { value: 0 },
            mousePos: { value: new THREE.Vector2(0, 0) }
        },
        vertexShader: `
            attribute float size;
            attribute float random;
            varying vec3 vColor;
            varying float vRandom;
            uniform float time;
            uniform float audioLevel;
            uniform float bassLevel;

            void main() {
                vColor = color;
                vRandom = random;
                vec3 pos = position;
                float expand = 1.0 + bassLevel * 0.5;
                pos *= expand;
                float wave = sin(pos.x * 0.01 + time) * cos(pos.y * 0.01 + time) * 20.0;
                pos.z += wave * (1.0 + audioLevel);
                float angle = time * 0.1 + random;
                float cosA = cos(angle);
                float sinA = sin(angle);
                pos.xz = mat2(cosA, -sinA, sinA, cosA) * pos.xz;
                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                float audioSize = 1.0 + audioLevel * 2.0 + bassLevel * 1.5;
                gl_PointSize = size * audioSize * (300.0 / -mvPosition.z);
            }
        `,
        fragmentShader: `
            varying vec3 vColor;
            varying float vRandom;
            uniform float time;
            uniform float audioLevel;

            void main() {
                vec2 center = gl_PointCoord - vec2(0.5);
                float dist = length(center);
                if (dist > 0.5) discard;
                float glow = 1.0 - dist * 2.0;
                glow = pow(glow, 1.5);
                vec3 finalColor = vColor * (1.0 + audioLevel * 0.5);
                finalColor += vec3(0.1, 0.05, 0.15) * sin(time + vRandom * 6.28) * 0.3;
                gl_FragColor = vec4(finalColor * glow, glow);
            }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexColors: true
    });

    particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    addCenterOrb();
}

function addCenterOrb() {
    const orbGeometry = new THREE.IcosahedronGeometry(30, 4);
    const orbMaterial = new THREE.ShaderMaterial({
        uniforms: {
            time: { value: 0 },
            audioLevel: { value: 0 }
        },
        vertexShader: `
            varying vec3 vNormal;
            varying vec3 vPosition;
            uniform float time;
            uniform float audioLevel;

            void main() {
                vNormal = normal;
                vPosition = position;
                vec3 pos = position;
                pos += normal * sin(time * 2.0 + position.y * 0.1) * 5.0 * (1.0 + audioLevel);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
            }
        `,
        fragmentShader: `
            varying vec3 vNormal;
            varying vec3 vPosition;
            uniform float time;
            uniform float audioLevel;

            void main() {
                vec3 viewDir = normalize(cameraPosition - vPosition);
                float fresnel = pow(1.0 - dot(viewDir, vNormal), 3.0);
                vec3 color1 = vec3(0.0, 0.96, 1.0);
                vec3 color2 = vec3(1.0, 0.0, 1.0);
                vec3 finalColor = mix(color1, color2, fresnel + sin(time) * 0.2);
                float alpha = fresnel * 0.8 + 0.2;
                alpha *= (1.0 + audioLevel * 0.5);
                gl_FragColor = vec4(finalColor, alpha);
            }
        `,
        transparent: true,
        side: THREE.DoubleSide
    });

    const orb = new THREE.Mesh(orbGeometry, orbMaterial);
    orb.name = 'centerOrb';
    scene.add(orb);
}

// ==================== 其他可视化模式 ====================
function initVisualizations() {
    // 波形
    const waveGeometry = new THREE.BufferGeometry();
    const wavePositions = new Float32Array(256 * 3);
    waveGeometry.setAttribute('position', new THREE.BufferAttribute(wavePositions, 3));
    const waveMaterial = new THREE.LineBasicMaterial({
        color: CONFIG.colors.primary,
        linewidth: 2
    });
    waveform = new THREE.Line(waveGeometry, waveMaterial);
    waveform.visible = false;
    scene.add(waveform);

    // 频谱柱
    const barGeometry = new THREE.BoxGeometry(5, 1, 5);
    const barMaterial = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.primary,
        transparent: true,
        opacity: 0.8
    });
    barMesh = new THREE.InstancedMesh(barGeometry, barMaterial, 64);
    barMesh.visible = false;
    scene.add(barMesh);

    // 圆形频谱
    const circGeometry = new THREE.BoxGeometry(3, 1, 3);
    const circMaterial = new THREE.MeshBasicMaterial({
        color: CONFIG.colors.primary,
        transparent: true,
        opacity: 0.8
    });
    circularMesh = new THREE.InstancedMesh(circGeometry, circMaterial, 128);
    circularMesh.visible = false;
    scene.add(circularMesh);
}

function updateVisualizations(audioData) {
    if (!analyser) return;

    analyser.getByteFrequencyData(frequencyData);

    switch(currentMode) {
        case 'wave':
            updateWaveform();
            break;
        case 'bars':
            updateBars(audioData);
            break;
        case 'circular':
            updateCircular(audioData);
            break;
    }
}

function updateWaveform() {
    analyser.getByteTimeDomainData(timeData);
    const positions = waveform.geometry.attributes.position.array;

    for (let i = 0; i < 256; i++) {
        positions[i * 3] = (i - 128) * 3;
        positions[i * 3 + 1] = (timeData[i] - 128) * 2;
        positions[i * 3 + 2] = 0;
    }

    waveform.geometry.attributes.position.needsUpdate = true;
}

function updateBars(audioData) {
    const dummy = new THREE.Object3D();

    for (let i = 0; i < 64; i++) {
        const value = frequencyData[i] / 255;
        const height = value * 100 + 1;

        dummy.position.set((i - 32) * 10, height / 2, 0);
        dummy.scale.set(1, height, 1);
        dummy.updateMatrix();
        barMesh.setMatrixAt(i, dummy.matrix);
    }

    barMesh.instanceMatrix.needsUpdate = true;
}

function updateCircular(audioData) {
    const dummy = new THREE.Object3D();
    const radius = 200;

    for (let i = 0; i < 128; i++) {
        const value = frequencyData[i] / 255;
        const angle = (i / 128) * Math.PI * 2;
        const height = value * 150 + 5;

        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;

        dummy.position.set(x, 0, z);
        dummy.scale.set(1, height, 1);
        dummy.lookAt(0, 0, 0);
        dummy.updateMatrix();
        circularMesh.setMatrixAt(i, dummy.matrix);
    }

    circularMesh.instanceMatrix.needsUpdate = true;
}

function switchVisualizationMode(mode) {
    currentMode = mode;

    particles.visible = (mode === 'particles');
    waveform.visible = (mode === 'wave');
    barMesh.visible = (mode === 'bars');
    circularMesh.visible = (mode === 'circular');

    const orb = scene.getObjectByName('centerOrb');
    if (orb) orb.visible = (mode === 'particles');
}

// ==================== 后处理效果 ====================
function initPostProcessing() {
    composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        1.5, 0.4, 0.85
    );
    composer.addPass(bloomPass);
}

// ==================== Web Audio API ====================
function initAudio() {
    frequencyData = new Uint8Array(256);
    timeData = new Uint8Array(256);
}

function setupAudioContext(source) {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    if (audioSource) {
        try { audioSource.disconnect(); } catch(e) {}
    }

    analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = CONFIG.smoothing;

    if (source.connect) {
        audioSource = source;
        audioSource.connect(analyser);
    } else {
        audioSource = audioContext.createMediaElementSource(source);
        audioSource.connect(analyser);
    }

    analyser.connect(audioContext.destination);

    frequencyData = new Uint8Array(analyser.frequencyBinCount);
    timeData = new Uint8Array(analyser.frequencyBinCount);
}

function getAudioData() {
    if (!analyser) return { average: 0, bass: 0, mid: 0, high: 0 };

    analyser.getByteFrequencyData(frequencyData);
    analyser.getByteTimeDomainData(timeData);

    const bassRange = frequencyData.slice(0, 10);
    const midRange = frequencyData.slice(10, 100);
    const highRange = frequencyData.slice(100, 200);

    const bass = bassRange.reduce((a, b) => a + b, 0) / bassRange.length / 255;
    const mid = midRange.reduce((a, b) => a + b, 0) / midRange.length / 255;
    const high = highRange.reduce((a, b) => a + b, 0) / highRange.length / 255;
    const average = (bass + mid + high) / 3;

    return {
        average: average * CONFIG.audioSensitivity,
        bass: bass * CONFIG.audioSensitivity,
        mid: mid * CONFIG.audioSensitivity,
        high: high * CONFIG.audioSensitivity
    };
}

// 节拍检测
function detectBeat(audioData) {
    const time = Date.now();
    if (audioData.bass > beatDetector.threshold && time - beatDetector.lastBeat > 200) {
        beatDetector.lastBeat = time;
        triggerBeatEffect();
        return true;
    }
    return false;
}

function triggerBeatEffect() {
    // 屏幕闪烁效果
    if (bloomPass && CONFIG.bloomEnabled) {
        const originalStrength = bloomPass.strength;
        bloomPass.strength = 3.0;
        setTimeout(() => {
            bloomPass.strength = originalStrength;
        }, 50);
    }

    // UI脉冲
    document.querySelectorAll('.neon-btn, .mode-btn.active').forEach(el => {
        el.classList.add('beat-pulse');
        setTimeout(() => el.classList.remove('beat-pulse'), 100);
    });
}

// ==================== 事件监听 ====================
function initEventListeners() {
    document.addEventListener('mousemove', onMouseMove);

    // 音频上传
    const uploadBtn = document.getElementById('upload-btn');
    const audioUpload = document.getElementById('audio-upload');
    uploadBtn.addEventListener('click', () => audioUpload.click());
    audioUpload.addEventListener('change', handleAudioUpload);

    // 演示模式
    document.getElementById('demo-btn').addEventListener('click', startDemoMode);

    // 麦克风
    document.getElementById('mic-btn').addEventListener('click', toggleMicrophone);

    // 可视化模式切换
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            switchVisualizationMode(e.target.dataset.mode);
        });
    });
}

function onMouseMove(event) {
    targetMouseX = (event.clientX / window.innerWidth) * 2 - 1;
    targetMouseY = -(event.clientY / window.innerHeight) * 2 + 1;

    const cursor = document.getElementById('cursor-glow');
    cursor.style.left = event.clientX + 'px';
    cursor.style.top = event.clientY + 'px';
}

function handleAudioUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const audio = new Audio();
    audio.src = URL.createObjectURL(file);

    audio.addEventListener('canplaythrough', () => {
        setupAudioContext(audio);
        bindAudioControls(audio, file.name);
    });
}

async function toggleMicrophone() {
    if (isMicActive) {
        // 停止麦克风
        if (audioSource && audioSource.mediaStream) {
            audioSource.mediaStream.getTracks().forEach(track => track.stop());
        }
        isMicActive = false;
        isPlaying = false;
        document.getElementById('mic-btn').classList.remove('active');
        document.getElementById('track-name').textContent = '未选择曲目';
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

        if (!audioContext) {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }

        const source = audioContext.createMediaStreamSource(stream);
        source.mediaStream = stream;
        setupAudioContext(source);

        isMicActive = true;
        isPlaying = true;
        document.getElementById('mic-btn').classList.add('active');
        document.getElementById('track-name').textContent = '🎤 麦克风输入';
        document.getElementById('audio-controls').classList.add('hidden');
    } catch (error) {
        console.error('麦克风访问失败:', error);
        alert('无法访问麦克风，请检查权限设置');
    }
}

function startDemoMode() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = CONFIG.smoothing;

    const oscillators = [];
    const frequencies = [60, 120, 240, 480, 960];

    frequencies.forEach((freq, i) => {
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        osc.type = ['sine', 'triangle', 'square'][i % 3];
        osc.frequency.value = freq;
        gain.gain.value = 0.1 / (i + 1);

        const lfo = audioContext.createOscillator();
        const lfoGain = audioContext.createGain();
        lfo.frequency.value = 0.5 + Math.random();
        lfoGain.gain.value = 0.05;
        lfo.connect(lfoGain);
        lfoGain.connect(gain.gain);
        lfo.start();

        osc.connect(gain);
        gain.connect(analyser);
        osc.start();
        oscillators.push({ osc, lfo });
    });

    analyser.connect(audioContext.destination);
    frequencyData = new Uint8Array(analyser.frequencyBinCount);
    timeData = new Uint8Array(analyser.frequencyBinCount);

    isPlaying = true;
    document.getElementById('track-name').textContent = '演示模式';
    document.getElementById('audio-controls').classList.remove('hidden');
    document.getElementById('play-btn').textContent = '⏹';
    document.getElementById('play-btn').onclick = () => {
        oscillators.forEach(({ osc, lfo }) => {
            osc.stop();
            lfo.stop();
        });
        isPlaying = false;
        document.getElementById('play-btn').textContent = '▶';
        document.getElementById('audio-controls').classList.add('hidden');
    };
}

function bindAudioControls(audio, fileName) {
    const playBtn = document.getElementById('play-btn');
    const progressBar = document.getElementById('progress-bar');
    const volumeBar = document.getElementById('volume-bar');
    const trackName = document.getElementById('track-name');
    const trackTime = document.getElementById('track-time');
    const controls = document.getElementById('audio-controls');

    controls.classList.remove('hidden');
    trackName.textContent = fileName;

    playBtn.onclick = () => {
        if (audioContext.state === 'suspended') audioContext.resume();
        if (audio.paused) {
            audio.play();
            playBtn.textContent = '⏸';
            isPlaying = true;
        } else {
            audio.pause();
            playBtn.textContent = '▶';
            isPlaying = false;
        }
    };

    audio.addEventListener('timeupdate', () => {
        const progress = (audio.currentTime / audio.duration) * 100;
        progressBar.value = progress;
        trackTime.textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
    });

    progressBar.addEventListener('input', (e) => {
        audio.currentTime = (e.target.value / 100) * audio.duration;
    });

    volumeBar.addEventListener('input', (e) => {
        audio.volume = e.target.value / 100;
    });

    audio.volume = 0.8;
}

function formatTime(seconds) {
    if (isNaN(seconds)) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// ==================== 设置面板 ====================
function initSettings() {
    const settingsToggle = document.getElementById('settings-toggle');
    const settingsPanel = document.getElementById('settings-panel');
    const settingsClose = document.getElementById('settings-close');

    settingsToggle.addEventListener('click', () => {
        settingsPanel.classList.toggle('hidden');
    });

    settingsClose.addEventListener('click', () => {
        settingsPanel.classList.add('hidden');
    });

    // 主题切换
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const theme = e.currentTarget.dataset.theme;
            document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            applyTheme(theme);
        });
    });

    // 背景切换
    document.querySelectorAll('[data-bg]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const bg = e.target.dataset.bg;
            document.querySelectorAll('[data-bg]').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            switchBackground(bg);
        });
    });

    // 粒子数量
    const particleCountSlider = document.getElementById('particle-count');
    const particleCountValue = document.getElementById('particle-count-value');
    particleCountSlider.addEventListener('input', (e) => {
        const count = parseInt(e.target.value);
        particleCountValue.textContent = count;
        CONFIG.particleCount = count;
        // 重建粒子系统
        scene.remove(particles);
        initParticles();
    });

    // 音频灵敏度
    const sensitivitySlider = document.getElementById('audio-sensitivity');
    const sensitivityValue = document.getElementById('sensitivity-value');
    sensitivitySlider.addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        sensitivityValue.textContent = value.toFixed(1);
        CONFIG.audioSensitivity = value;
    });

    // 泛光效果
    document.getElementById('bloom-toggle').addEventListener('change', (e) => {
        CONFIG.bloomEnabled = e.target.checked;
        if (bloomPass) {
            bloomPass.enabled = e.target.checked;
        }
    });
}

function applyTheme(themeName) {
    currentTheme = themeName;
    const theme = THEMES[themeName];
    CONFIG.colors = theme.colors;

    // 更新CSS变量
    document.body.setAttribute('data-theme', themeName);

    // 更新Three.js颜色
    const color1 = new THREE.Color(theme.colors.primary);
    const color2 = new THREE.Color(theme.colors.secondary);

    scene.fog.color.setHex(theme.colors.fog);
    renderer.setClearColor(theme.colors.fog, 1);

    // 更新粒子颜色
    if (particles) {
        const colors = particles.geometry.attributes.color.array;
        for (let i = 0; i < CONFIG.particleCount; i++) {
            const mixRatio = Math.random();
            const mixedColor = color1.clone().lerp(color2, mixRatio);
            colors[i * 3] = mixedColor.r;
            colors[i * 3 + 1] = mixedColor.g;
            colors[i * 3 + 2] = mixedColor.b;
        }
        particles.geometry.attributes.color.needsUpdate = true;
    }

    // 更新背景着色器
    if (backgroundMaterial) {
        backgroundMaterial.uniforms.color1.value.setHex(theme.colors.primary);
        backgroundMaterial.uniforms.color2.value.setHex(theme.colors.secondary);
    }

    // 更新其他可视化颜色
    if (waveform) waveform.material.color.setHex(theme.colors.primary);
    if (barMesh) barMesh.material.color.setHex(theme.colors.primary);
    if (circularMesh) circularMesh.material.color.setHex(theme.colors.primary);
}

// ==================== 鼠标光效 ====================
function initCursor() {
    const cursor = document.getElementById('cursor-glow');
    document.querySelectorAll('a, button, .neon-btn, .mode-btn, .theme-btn, .setting-btn').forEach(el => {
        el.addEventListener('mouseenter', () => cursor.classList.add('expanded'));
        el.addEventListener('mouseleave', () => cursor.classList.remove('expanded'));
    });
}

// ==================== 动画循环 ====================
function animate() {
    requestAnimationFrame(animate);

    const time = clock.getElapsedTime();
    const audioData = getAudioData();

    mouseX += (targetMouseX - mouseX) * 0.05;
    mouseY += (targetMouseY - mouseY) * 0.05;

    // 更新背景
    if (backgroundMaterial) {
        backgroundMaterial.uniforms.time.value = time;
    }

    // 更新粒子
    if (particleMaterial && currentMode === 'particles') {
        particleMaterial.uniforms.time.value = time;
        particleMaterial.uniforms.audioLevel.value = audioData.average;
        particleMaterial.uniforms.bassLevel.value = audioData.bass;
        particleMaterial.uniforms.highLevel.value = audioData.high;
        particleMaterial.uniforms.mousePos.value.set(mouseX, mouseY);
    }

    // 更新中心光球
    const orb = scene.getObjectByName('centerOrb');
    if (orb && currentMode === 'particles') {
        orb.material.uniforms.time.value = time;
        orb.material.uniforms.audioLevel.value = audioData.average;
        orb.rotation.y = time * 0.2;
        orb.rotation.x = Math.sin(time * 0.3) * 0.2;
        const scale = 1 + audioData.bass * 0.5;
        orb.scale.setScalar(scale);
    }

    // 更新可视化
    updateVisualizations(audioData);

    // 节拍检测
    if (isPlaying) {
        detectBeat(audioData);
    }

    // 相机跟随鼠标
    camera.position.x += (mouseX * 100 - camera.position.x) * 0.02;
    camera.position.y += (mouseY * 50 - camera.position.y) * 0.02;
    camera.lookAt(scene.position);

    // 粒子整体旋转
    if (particles && currentMode === 'particles') {
        particles.rotation.y = time * 0.05;
    }

    // 调整泛光强度
    if (bloomPass && CONFIG.bloomEnabled) {
        bloomPass.strength = 1.5 + audioData.bass * 1.5;
    }

    composer.render();
}

console.log('🎵 音律空间 v2.0 已启动');
console.log('功能: 主题切换 | 背景着色器 | 多种可视化 | 麦克风输入 | 节拍检测');
