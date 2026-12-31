// One line drawing for each group, on the same 24-unit grid as the other tools.
const PATHS = {
  home: 'M4 11.5 12 5l8 6.5M6.500 10v9h11v-9M10.500 19v-5h3v5', bills: 'M13 3 6 13.500h5L10.500 21 18 10.500h-5z', food: 'M3.500 5H6l2.200 10h9.300l2-7H7M9.500 19.500h.01M16.500 19.500h.01',
  eat: 'M8 4v16M5 4v4.500a3 3 0 0 0 6 0V4M16.500 20V4c-2.500 1.500-3 4.500-3 8h3', move: 'M5 16.500v-4l2-5.500h10l2 5.500v4zM5 12.500h14M7.500 16.500V19M16.500 16.500V19M8 14.500h.01M16 14.500h.01', health: 'M12 19.500C6 15.500 4 12.500 4 9.500a4 4 0 0 1 8-1.500 4 4 0 0 1 8 1.500c0 3-2 6-8 10z',
  shop: 'M6 8.500h12l1 11H5zM9 8.500V7a3 3 0 0 1 6 0v1.500', fun: 'M4 6h16v12H4zM10.500 9.500v5l4-2.500z', learn: 'M3.500 9.500 12 5.500l8.500 4L12 13.500zM7 11.500V16c3 2 7 2 10 0v-4.500', trip: 'M10.500 13.500 4 11l1.500-1.500 6.500.5 4.500-4.500c1.500-1.500 3 0 1.500 1.500L13.500 11.500l.5 6.500-1.500 1.500-2-6zM7 17l3.500-3.500',
  family: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.500 19c.500-4 2.500-5.500 5.500-5.500s5 1.500 5.500 5.500M16 12.500a2.200 2.200 0 1 0 0-4.400M17 14.500c2 .5 3 2 3.500 4.500', fees: 'M6.500 17.500l11-11M8 9.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM16 17.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z', cash: 'M3.500 7h17v10h-17zM12 14.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400zM6.500 12h.01M17.500 12h.01',
  card: 'M3.500 6.500h17v11h-17zM3.500 10.500h17M7 14.500h3', send: 'M20 4.500 4 11l6 2.500L12.500 19.500zM10 13.500l4-4', other: 'M6 12h.01M12 12h.01M18 12h.01', own: 'M5 8.500h13m-3.500-3.500L18 8.500 14.500 12M19 15.500H6m3.500-3.500L6 15.500 9.500 19', in: 'M12 4.500v11m-4.500-4.500 4.500 4.500 4.500-4.500M5 19.500h14',
  rest: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z', again: 'M5 12a7 7 0 0 1 12-5l2 2M19 5v4h-4M19 12a7 7 0 0 1-12 5l-2-2M5 19v-4h4', twice: 'M9 9h11v11H9zM15 9V4H4v11h5', change: 'M4 17 9.500 11l3.500 3.500L20 7M15 7h5v5', unread: 'M7 3h7l4 4v14H7zM14 3v4h4M12.500 11v4M12.500 17.500v.01', keep: 'M7 3h10v18H7zM12 7.500V14m-2.500-2.500L12 14l2.500-2.500M11 18h2', kept: 'M7 3h10v18H7zM9.800 11.500h4.400M9.800 8.500h4.400M9.800 14.500h2.400M11 18h2',
};
export function mark(name) {
  const make = (t) => document.createElementNS('http://www.w3.org/2000/svg', t), svg = make('svg'), path = make('path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'i'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', PATHS[name] || PATHS.other); if (name === 'other') path.setAttribute('stroke-width', '3');
  svg.append(path); return svg;
}
