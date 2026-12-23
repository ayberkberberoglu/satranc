// 25 tema. Sıra: kimlik, ad, sayfa, panel, yazı, soluk yazı, çizgi, vurgu, vurgu üstü yazı,
// açık kare, koyu kare, beyaz taş (dolgu, çizgi), siyah taş (dolgu, çizgi, ayrıntı), doku
(() => {
  const WOOD = 'repeating-linear-gradient(93deg,rgba(80,40,10,.10) 0 2px,transparent 2px 7px,rgba(255,230,190,.07) 7px 8px,transparent 8px 13px)';
  const MARBLE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='m'%3E%3CfeTurbulence type='turbulence' baseFrequency='.018 .045' numOctaves='4' seed='9' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 -1.3 0 0 0 .42'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23m)'/%3E%3C/svg%3E")`;
  const TILE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cg fill='none' stroke='white' stroke-opacity='.16' stroke-width='1.5'%3E%3Ccircle cx='20' cy='20' r='13'/%3E%3Cpath d='M20 3 L25 15 L37 20 L25 25 L20 37 L15 25 L3 20 L15 15 Z'/%3E%3C/g%3E%3C/svg%3E")`;
  const STARS = `radial-gradient(circle at 20% 30%,rgba(255,255,255,.55) 0 1px,transparent 1.6px),radial-gradient(circle at 70% 65%,rgba(255,255,255,.35) 0 1px,transparent 1.6px),radial-gradient(circle at 45% 85%,rgba(255,255,255,.25) 0 .8px,transparent 1.4px)`;
  const SCAN = 'repeating-linear-gradient(0deg,rgba(0,0,0,.09) 0 2px,transparent 2px 4px)';

  const rows = [
    ['ceviz', 'Ceviz', '#241a13', '#31241b', '#f3e7d5', '#bba68c', '#4b392b', '#e3a653', '#24160a', '#e6c79b', '#9c6b43', '#fff6e6', '#4a2f1a', '#35211a', '#140b06', '#e8cfa8', WOOD],
    ['turnuva', 'Turnuva', '#e6ece6', '#fbfdfb', '#14261c', '#55695d', '#cbd8ce', '#22633f', '#ffffff', '#eeeed5', '#6f9457', '#ffffff', '#222222', '#3a3a38', '#111111', '#eeeeee'],
    ['gece', 'Gece', '#0d1322', '#161f36', '#e0e7f7', '#93a1c0', '#2a375a', '#86adff', '#0b1225', '#a9b9d6', '#4d5f86', '#f7f9ff', '#1b2540', '#161d31', '#05080f', '#b9c8ee'],
    ['mermer', 'Mermer', '#dcdad7', '#f7f6f4', '#222427', '#5c5e63', '#cfccc8', '#7c3145', '#ffffff', '#efece6', '#8d9a99', '#fffdf8', '#3b3b40', '#3c2530', '#180d12', '#ead9cf', MARBLE],
    ['neon', 'Neon', '#130a22', '#1f1136', '#f6eaff', '#b298d2', '#3d2663', '#ff62c6', '#250418', '#4a3377', '#281748', '#e8fcff', '#12c2d6', '#2b0b25', '#ff4fc0', '#ff9bda'],
    ['gul', 'Gül Ağacı', '#2a1114', '#3a191d', '#f8e6e1', '#c9a29c', '#572a2f', '#e8907c', '#2a0b0b', '#e9c3ae', '#8e3f3c', '#fff5ef', '#4d1d1c', '#33151a', '#12060a', '#f0c3b5', WOOD],
    ['abanoz', 'Abanoz', '#0f0e0d', '#1b1917', '#eeeae3', '#a39d93', '#34302b', '#d8c08c', '#1a1406', '#cfc4ae', '#5a4f43', '#fffaf0', '#2d261d', '#191513', '#000000', '#d8c08c', WOOD],
    ['akcaagac', 'Akçaağaç', '#f1e6d3', '#fdf8ee', '#3a2a17', '#776349', '#e0d0b4', '#9a5b1f', '#ffffff', '#f6e3bd', '#c4935c', '#fffdf7', '#5a3a1a', '#4a2e1a', '#22130a', '#f3dcb8', WOOD],
    ['kahve', 'Kahve', '#3b2a22', '#4a362c', '#f7ece1', '#cdb4a0', '#66493a', '#f0b98a', '#31190a', '#e3d0bd', '#8a6450', '#fffaf4', '#3f281c', '#3a2319', '#1a0e08', '#e9cbb0', WOOD],
    ['okyanus', 'Okyanus', '#06283a', '#0b3850', '#e2f5fb', '#8fc0d2', '#15536f', '#4fd1c5', '#04262a', '#bfe3e8', '#2f7f99', '#f6feff', '#0b3a4d', '#0d2c42', '#020d17', '#a8e4ee'],
    ['orman', 'Orman', '#132016', '#1d2e20', '#e8f2e2', '#9db89a', '#33492f', '#c2d66b', '#1a2004', '#cfd9b2', '#55703f', '#fbfff2', '#24361a', '#1f2a17', '#090d05', '#cfe0a8'],
    ['col', 'Çöl', '#f0dfc2', '#fbf2e0', '#452a12', '#7d5f3f', '#e2caa0', '#a8451c', '#ffffff', '#f7e2b5', '#c9884a', '#fffaf0', '#5d3210', '#5b2c1a', '#2b1208', '#ffd9a8'],
    ['kar', 'Kar', '#eef3f8', '#ffffff', '#16263a', '#566980', '#d5dfea', '#2563a8', '#ffffff', '#ffffff', '#a9c0d8', '#ffffff', '#31465f', '#31465f', '#101d2e', '#dbe9f8'],
    ['lavanta', 'Lavanta', '#e9e4f5', '#f9f7fe', '#2d2247', '#665a85', '#d6cdec', '#6a46b8', '#ffffff', '#ece6fa', '#9d87cc', '#ffffff', '#3c2d63', '#3b2b5e', '#1b1130', '#ddd0fa'],
    ['kiraz', 'Kiraz Çiçeği', '#fbe7ec', '#fff6f8', '#48202d', '#8a5867', '#f1ccd6', '#b92f5b', '#ffffff', '#ffe9ee', '#dd8fa3', '#ffffff', '#6d2a3f', '#5c2435', '#2b0d17', '#ffcbd8'],
    ['nane', 'Nane', '#dff3ea', '#f5fcf9', '#0f332a', '#46705f', '#bfe3d3', '#0f7a62', '#ffffff', '#e6f8ef', '#78bfa3', '#ffffff', '#14493b', '#1d4a3e', '#08231b', '#c5f1df'],
    ['gunbatimi', 'Gün Batımı', '#2b1233', '#3b1a44', '#ffeede', '#d3a9b8', '#5a2a60', '#ff9a56', '#30130a', '#ffc9a0', '#b2506c', '#fff8ef', '#54183a', '#3a1540', '#170519', '#ffbd9c'],
    ['komur', 'Kömür', '#1d1f21', '#292c2f', '#ecedee', '#a5a9ae', '#43474c', '#f2c14e', '#241a02', '#c3c6c9', '#666c72', '#ffffff', '#2a2d30', '#232528', '#08090a', '#d3d6da'],
    ['zumrut', 'Zümrüt', '#04241c', '#083429', '#e3f9ef', '#8fc4ae', '#125141', '#e7c15d', '#241b02', '#d5ebdc', '#14805f', '#fdfffb', '#064031', '#0b2a22', '#01100c', '#e7c15d', MARBLE],
    ['yakut', 'Yakut', '#22060f', '#330b17', '#ffe8ec', '#cf9aa5', '#541527', '#ff6b81', '#2c040b', '#f0cfd3', '#9c1f3c', '#fffafa', '#5a0d1f', '#2c0a14', '#0f0206', '#ffb6c2', MARBLE],
    ['altin', 'Altın', '#17130a', '#241e10', '#fbf0cf', '#bfae7e', '#423719', '#f0c646', '#221800', '#f3dc99', '#a8842b', '#fffdf2', '#4f3b05', '#2a2108', '#0c0902', '#f3d676', MARBLE],
    ['uzay', 'Uzay', '#05060f', '#0f1122', '#e6e8ff', '#989cc4', '#232749', '#b7a1ff', '#160c33', '#575d8f', '#252a4d', '#f4f2ff', '#4b3fa0', '#0b0b18', '#8f7ff0', '#c9c0ff', STARS],
    ['retro', 'Retro Ekran', '#9bbc0f', '#c4d870', '#0f380f', '#285028', '#7c9a12', '#0f380f', '#e0f8d0', '#d3e6a1', '#6b8c2a', '#f4ffe0', '#0f380f', '#1e4a1e', '#061f06', '#c8e890', SCAN],
    ['cini', 'Çini', '#f2f5f7', '#ffffff', '#0d2c52', '#4f6785', '#d3deea', '#c0392b', '#ffffff', '#e8f4f6', '#1f6fa8', '#ffffff', '#123a63', '#123a63', '#061a30', '#8fe0e6', TILE],
    ['lav', 'Lav', '#140705', '#220c08', '#ffe9df', '#c99887', '#44170e', '#ff6a2b', '#2a0b00', '#8a5a4c', '#3a160f', '#fff1e6', '#b33a0e', '#120403', '#ff6a2b', '#ffb088'],
  ];
  window.THEMES = rows.map(r => {
    const [id, name, bg, panel, ink, muted, line, accent, onAccent, light, dark, wf, wl, bf, bl, bd, tex] = r;
    return { id, name, vars: { bg, panel, ink, muted, line, accent, 'on-accent': onAccent, light, dark, wf, wl, wd: wl, bf, bl, bd, tex: tex || 'none' } };
  });
})();
