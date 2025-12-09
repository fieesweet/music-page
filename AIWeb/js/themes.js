/**
 * 主题和背景着色器配置
 */

export const THEMES = {
    neon: {
        name: '霓虹',
        colors: {
            primary: 0x00f5ff,
            secondary: 0xff00ff,
            accent: 0xffff00,
            fog: 0x0a0a0f
        }
    },
    cyberpunk: {
        name: '赛博朋克',
        colors: {
            primary: 0xff006e,
            secondary: 0x8338ec,
            accent: 0x00f5d4,
            fog: 0x0d0221
        }
    },
    aurora: {
        name: '极光',
        colors: {
            primary: 0x00ff87,
            secondary: 0x60efff,
            accent: 0xff6ac1,
            fog: 0x0a1828
        }
    },
    blackhole: {
        name: '黑洞',
        colors: {
            primary: 0xff6600,
            secondary: 0xff0055,
            accent: 0xffaa00,
            fog: 0x000000
        }
    }
};

// 星空背景着色器
export const STARFIELD_SHADER = {
    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform float time;
        uniform vec3 color1;
        uniform vec3 color2;
        varying vec2 vUv;

        float random(vec2 st) {
            return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123);
        }

        void main() {
            vec2 uv = vUv;

            // 创建星星
            vec2 starUV = uv * 100.0;
            vec2 cellID = floor(starUV);
            vec2 localUV = fract(starUV) - 0.5;

            float star = 0.0;
            for(int i = -1; i <= 1; i++) {
                for(int j = -1; j <= 1; j++) {
                    vec2 offset = vec2(float(i), float(j));
                    vec2 neighborID = cellID + offset;
                    float rand = random(neighborID);

                    if(rand > 0.95) {
                        vec2 starPos = vec2(random(neighborID * 2.0), random(neighborID * 3.0)) - 0.5;
                        starPos += offset;
                        float dist = length(localUV - starPos);
                        float brightness = random(neighborID * 4.0);
                        float twinkle = sin(time * (1.0 + rand) + rand * 100.0) * 0.5 + 0.5;
                        star += brightness * twinkle / (dist * 100.0 + 1.0);
                    }
                }
            }

            // 背景渐变
            vec3 bgColor = mix(vec3(0.0), color1 * 0.1, uv.y);

            // 添加星星
            vec3 finalColor = bgColor + star * mix(color1, color2, 0.5);

            gl_FragColor = vec4(finalColor, 1.0);
        }
    `
};

// 流体背景着色器
export const FLUID_SHADER = {
    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform float time;
        uniform vec3 color1;
        uniform vec3 color2;
        varying vec2 vUv;

        void main() {
            vec2 uv = vUv * 2.0 - 1.0;

            // 流体效果
            float dist = length(uv);
            float angle = atan(uv.y, uv.x);

            float wave1 = sin(dist * 5.0 - time * 0.5 + angle * 2.0) * 0.5 + 0.5;
            float wave2 = sin(dist * 3.0 - time * 0.3 - angle * 3.0) * 0.5 + 0.5;
            float wave3 = sin(dist * 7.0 + time * 0.7 + angle) * 0.5 + 0.5;

            float pattern = wave1 * wave2 + wave3 * 0.5;

            vec3 color = mix(color1, color2, pattern);
            color = mix(vec3(0.0), color, smoothstep(1.5, 0.0, dist));

            gl_FragColor = vec4(color * 0.3, 1.0);
        }
    `
};

// 噪声云背景着色器
export const NOISE_SHADER = {
    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform float time;
        uniform vec3 color1;
        uniform vec3 color2;
        varying vec2 vUv;

        // 改进的噪声函数
        vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
        vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
        vec3 permute(vec3 x) { return mod289(((x*34.0)+1.0)*x); }

        float snoise(vec2 v) {
            const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
            vec2 i  = floor(v + dot(v, C.yy));
            vec2 x0 = v -   i + dot(i, C.xx);
            vec2 i1;
            i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
            vec4 x12 = x0.xyxy + C.xxzz;
            x12.xy -= i1;
            i = mod289(i);
            vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
            vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
            m = m*m;
            m = m*m;
            vec3 x = 2.0 * fract(p * C.www) - 1.0;
            vec3 h = abs(x) - 0.5;
            vec3 ox = floor(x + 0.5);
            vec3 a0 = x - ox;
            m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
            vec3 g;
            g.x  = a0.x  * x0.x  + h.x  * x0.y;
            g.yz = a0.yz * x12.xz + h.yz * x12.yw;
            return 130.0 * dot(m, g);
        }

        float fbm(vec2 uv) {
            float value = 0.0;
            float amplitude = 0.5;
            float frequency = 1.0;

            for(int i = 0; i < 5; i++) {
                value += amplitude * snoise(uv * frequency);
                amplitude *= 0.5;
                frequency *= 2.0;
            }

            return value;
        }

        void main() {
            vec2 uv = vUv * 3.0;

            // 移动的噪声
            float noise1 = fbm(uv + time * 0.1);
            float noise2 = fbm(uv + time * 0.15 + vec2(100.0));

            float pattern = (noise1 + noise2) * 0.5 + 0.5;

            vec3 color = mix(color1, color2, pattern);
            color = color * (0.3 + pattern * 0.3);

            gl_FragColor = vec4(color, 1.0);
        }
    `
};
