import animate from 'tailwindcss-animate';

/** @type {import('tailwindcss').Config} */
export default {
    content: [
        './index.html',
        './*.{ts,tsx}',
        './{components,lib,utils,config,data}/**/*.{ts,tsx}',
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Inter', 'sans-serif'],
                mono: ['Roboto Mono', 'monospace'],
            },
            colors: {
                background: '#09090b',
                surface: '#18181b',
                border: '#27272a',
            },
        },
    },
    plugins: [animate],
};
