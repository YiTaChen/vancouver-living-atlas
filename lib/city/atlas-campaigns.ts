import {
  gallery,
  santa,
  roadster,
  flight,
  tesla,
  rocket,
  rail,
  harbour,
  type Illustration,
} from './atlas-poster-art';

export interface AtlasCampaign {
  readonly id: string;
  readonly title: readonly [string, string];
  readonly caption: string;
  /** Sky, horizon, headline, accent and ink. */
  readonly palette: readonly [string, string, string, string, string];
  readonly illustrate: Illustration;
  readonly darkSubtitle?: boolean;
}

// House artwork, not real-world offers. One entry serves every station and car.
// The renderer also accepts a campaign object directly for one-off placements.
export const campaigns: readonly AtlasCampaign[] = [
  {
    id: 'snow',
    title: ['LET IT', 'SNOW'],
    caption: 'A white night at the Art Gallery',
    palette: ['#092855', '#19a7ad', '#fff9dc', '#ffe398', '#05223c'],
    illustrate: gallery,
  },
  {
    id: 'drive',
    title: ['NIGHT', 'DRIVE'],
    caption: 'Take the roadster downtown',
    palette: ['#380e39', '#ff5e43', '#fff7dc', '#ffbe59', '#23132f'],
    illustrate: roadster,
  },
  {
    id: 'flight',
    title: ['HARBOUR', 'FLIGHT'],
    caption: 'Fly a floatplane over Coal Harbour',
    palette: ['#005e7c', '#aee4d8', '#fff5de', '#ffca67', '#093653'],
    illustrate: flight,
  },
  {
    id: 'sleigh',
    title: ['FIND', 'SANTA'],
    caption: 'Watch for gifts on the rooftops',
    palette: ['#640d27', '#eb4932', '#fff7dc', '#ffd067', '#400d2b'],
    illustrate: santa,
  },
  {
    id: 'electric',
    title: ['TESLA', 'ROADSTER'],
    caption: 'Take the wheel in the Atlas',
    palette: ['#171b48', '#9279ee', '#faf9ff', '#90ffec', '#101334'],
    illustrate: tesla,
  },
  {
    id: 'launch',
    title: ['LIFT', 'OFF'],
    caption: 'Ride the rocket into space',
    palette: ['#0b1433', '#2352af', '#fffbef', '#ff9d57', '#071631'],
    illustrate: rocket,
  },
  {
    id: 'cruise',
    title: ['FALSE', 'CREEK'],
    caption: 'See the city from the water',
    palette: ['#f8b568', '#fb8869', '#132e47', '#fff4ce', '#12324a'],
    illustrate: harbour,
    darkSubtitle: true,
  },
  {
    id: 'rail',
    title: ['NEXT', 'STOP'],
    caption: 'Ride the Expo Line to Science World',
    palette: ['#073e54', '#5bbebe', '#fffce7', '#ffc447', '#092538'],
    illustrate: rail,
  },
];

export function chooseCampaign(slot: string, index: number): string {
  let seed = 0;
  for (const letter of slot)
    seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) >>> 0;
  // Advance by one through the complete roster, including after odd-sized additions.
  const count = campaigns.length;
  return campaigns[
    ((((seed % count) + (seed & 1 ? -index : index)) % count) + count) % count
  ].id;
}

type Surface = CanvasRenderingContext2D;
function lettering(
  c: Surface,
  copy: string,
  x: number,
  y: number,
  width: number,
  size: number,
  color: string,
  weight = 900,
) {
  c.fillStyle = color;
  c.font =
    weight +
    ' ' +
    size +
    'px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  const extent = c.measureText(copy).width;
  c.save();
  c.translate(x, y);
  c.scale(width / Math.max(1, extent), 1);
  c.fillText(copy, 0, 0);
  c.restore();
}
function imprint(
  c: Surface,
  x: number,
  y: number,
  color: string,
  scale: number,
) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.strokeStyle = color;
  c.lineWidth = 3.5;
  c.beginPath();
  c.arc(20, 20, 18, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.moveTo(7, 26);
  c.lineTo(17, 12);
  c.lineTo(25, 26);
  c.moveTo(21, 20);
  c.lineTo(26, 14);
  c.lineTo(33, 26);
  c.stroke();
  lettering(c, 'VANCOUVER', 53, 18, 150, 22, color);
  lettering(c, 'L I V I N G   A T L A S', 54, 36, 148, 13, color, 700);
  c.restore();
}

/** Responsive print layouts. Draw in a clipped cell so artwork can safely bleed
 * and the caller can batch unrelated campaigns into one texture. */
export function drawCampaign(
  c: Surface,
  campaign: string | AtlasCampaign,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const ad =
    typeof campaign === 'string'
      ? campaigns.find((a) => a.id === campaign)
      : campaign;
  if (!ad || !(width > 0 && height > 0)) return;
  const [sky, horizon, paper, accent, ink] = ad.palette;
  if (
    typeof c.createLinearGradient !== 'function' ||
    typeof c.measureText !== 'function' ||
    typeof Path2D === 'undefined'
  ) {
    c.fillStyle = sky;
    c.fillRect(x, y, width, height);
    c.fillStyle = paper;
    c.fillText(
      ad.title.join(' '),
      x + width * 0.06,
      y + height * 0.5,
      width * 0.88,
    );
    return;
  }
  const aspect = width / height,
    strip = aspect > 2,
    panel = aspect > 1;
  const w = strip ? 1320 : panel ? 820 : 600,
    h = strip ? 415 : panel ? 640 : 870;
  c.save();
  c.translate(x, y);
  c.scale(width / w, height / h);
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  const sunset = c.createLinearGradient(0, 0, 0, h * 0.87);
  sunset.addColorStop(0, sky);
  sunset.addColorStop(0.37, sky);
  sunset.addColorStop(1, horizon);
  c.fillStyle = sunset;
  c.fillRect(0, 0, w, h);
  c.save();
  if (strip) {
    c.translate(670, -8);
    c.scale(1.09, 0.85);
  } else if (panel) {
    c.translate(327, 92);
    c.scale(0.83, 0.98);
  } else c.translate(0, 277);
  ad.illustrate(c, ad.palette);
  c.restore();
  if (panel) {
    const fade = c.createLinearGradient(0, 0, strip ? 815 : 542, 0);
    fade.addColorStop(0, sky);
    fade.addColorStop(strip ? 0.73 : 0.67, sky);
    fade.addColorStop(1, sky + '00');
    c.fillStyle = fade;
    c.fillRect(0, 0, w, h);
    const tx = strip ? 47 : 38;
    imprint(c, tx, 33, paper, strip ? 1.05 : 1.09);
    lettering(
      c,
      ad.title[0],
      tx - 4,
      strip ? 200 : 258,
      strip ? 536 : 333,
      strip ? 137 : 134,
      paper,
    );
    lettering(
      c,
      ad.title[1],
      tx - 4,
      strip ? 313 : 388,
      strip ? 536 : 339,
      strip ? 137 : 132,
      ad.darkSubtitle ? ink : accent,
    );
    lettering(
      c,
      ad.caption,
      tx,
      strip ? 377 : 499,
      strip ? 512 : 350,
      strip ? 31 : 24,
      paper,
      700,
    );
    if (!strip) {
      c.fillStyle = ink;
      c.fillRect(0, h - 60, w, 60);
      lettering(
        c,
        'V A N C O U V E R    /    B C',
        tx,
        h - 22,
        262,
        20,
        '#fff6db',
      );
    }
  } else {
    imprint(c, 34, 28, paper, 1.04);
    c.fillStyle = paper;
    c.fillRect(271, 47, 294, 2);
    lettering(c, ad.title[0], 27, 174, 535, 123, paper);
    lettering(
      c,
      ad.title[1],
      27,
      281,
      535,
      123,
      ad.darkSubtitle ? ink : accent,
    );
    c.fillStyle = ink;
    c.fillRect(0, 781, w, 89);
    c.fillStyle = accent;
    c.fillRect(34, 788, 532, 3);
    lettering(c, ad.caption, 34, 839, 531, 31, '#fff9e8', 700);
  }
  c.restore();
}
