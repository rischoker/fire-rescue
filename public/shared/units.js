// Unidades de bomberos que el estudiante elige (en lugar de "héroes"). Insignia = cruz de Malta en SVG.
(function (root) {
  const UNITS = [
    { id: 'Engine', name: 'Engine 7', n: '7', c: '#c8102e' },
    { id: 'Ladder', name: 'Ladder 12', n: '12', c: '#e8a317' },
    { id: 'Rescue', name: 'Rescue 1', n: 'R1', c: '#1f6fd1' },
    { id: 'Squad', name: 'Squad 41', n: '41', c: '#2a9d4b' },
    { id: 'Hazmat', name: 'Hazmat 3', n: 'H3', c: '#7d3cc4' },
    { id: 'Medic', name: 'Medic 9', n: 'M9', c: '#d94f8a' },
  ];
  function badge(id, size = 64) {
    const u = UNITS.find(u => u.id === id) || UNITS[0];
    // cruz de Malta: cuatro brazos que se abren hacia afuera
    const arm = 'M50 50 L38 8 Q50 14 62 8 Z';
    const arms = [0, 90, 180, 270].map(a => `<path d="${arm}" transform="rotate(${a} 50 50)" fill="${u.c}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`).join('');
    const fs = u.n.length > 2 ? 15 : 20;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">${arms}
      <circle cx="50" cy="50" r="21" fill="#111" stroke="#fff" stroke-width="3"/>
      <circle cx="50" cy="50" r="15" fill="none" stroke="${u.c}" stroke-width="2"/>
      <text x="50" y="${50 + fs * 0.36}" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${fs}" fill="#fff">${u.n}</text></svg>`;
  }
  const api = { UNITS, badge, get: id => UNITS.find(u => u.id === id) || UNITS[0] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.UNITS = api;
})(typeof self !== 'undefined' ? self : this);
