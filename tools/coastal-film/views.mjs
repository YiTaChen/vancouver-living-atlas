// Local metres, vertical FoV, hour. Each take is a moving 3D camera on the
// actual Atlas scene. Separate times let a short reel follow the city to dusk.
export const shots = [
  [
    'The North Shore',
    16.35,
    [402, 218, 684, 480, 123, 12, 28],
    [521, 179, 599, 538, 118, 27, 29],
  ],
  [
    'The peninsula',
    16.95,
    [1250, 245, 445, 878, 80, -219, 28],
    [1192, 185, 340, 913, 86, -193, 31],
  ],
  [
    'Harbour Centre',
    17.72,
    [1194, 183, 242, 1125, 156, 157, 29],
    [1133, 160, 231, 1131, 162, 144, 34],
  ],
  [
    'Gastown',
    15.95,
    [1470, 10.95, 210.2, 1512, 9.7, 218.1, 35],
    [1493, 10.6, 214.9, 1532, 9.7, 222.4, 34],
  ],
  [
    'West End',
    18.92,
    [98, 101, -452, 239, 74, -247, 35],
    [151, 89, -435, 242, 69, -207, 38],
  ],
  [
    'Coal Harbour',
    19.55,
    [50, 40, -946, 279, 67, -34, 23],
    [151, 61, -903, 296, 68, -62, 24],
  ],
  [
    'Last light',
    19.93,
    [1289, 185, 348, 840, 92, -40, 32],
    [1220, 158, 285, 807, 119, -60, 34],
  ],
  [
    'After dark',
    21.35,
    [555, 149, -599, 608, 84, 44, 29],
    [456, 119, -556, 546, 91, 41, 30],
  ],
];

export function frame(shot, t) {
  const [, hour, start, end] = shot;
  const u = t * 0.65 + 0.35 * t * t * (3 - 2 * t);
  return { hour, pose: start.map((a, i) => a + (end[i] - a) * u) };
}
