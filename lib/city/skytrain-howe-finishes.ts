import * as THREE from 'three';

const patterns = {
  howeFloor: {
    span: [1.2, 0.84],
    vertical: false,
    roughness: 0.7,
    metalness: 0.04,
  },
  howeCeiling: {
    span: [1.6, 1.2],
    vertical: false,
    roughness: 0.64,
    metalness: 0.12,
  },
  howePerforated: {
    span: [0.18, 0.18],
    vertical: true,
    roughness: 0.78,
    metalness: 0.17,
  },
  howeStainless: {
    span: [0.5, 0.5],
    vertical: true,
    roughness: 0.34,
    metalness: 0.39,
  },
} as const;
type Surface = keyof typeof patterns;

/** Small, original repeating colour maps. Coordinates are attached to the
 * station's surfaces at metre scale. No site photograph is a runtime asset. */
export function howeFinish(material: string) {
  if (!Object.hasOwn(patterns, material)) return undefined;
  const id = material as Surface,
    style = patterns[id],
    size = 128,
    bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4,
        grain =
          (((Math.imul(x + 1, 731) ^ Math.imul(y + 1, 1097)) >>> 4) % 17) - 8;
      let red: number,
        green: number,
        blue: number,
        variation = 0;
      if (id === 'howeFloor') {
        const grout = x % 32 < 1 || y % 32 < 1,
          tile = ((Math.floor(x / 32) * 5 + Math.floor(y / 32) * 3) % 7) - 3;
        [red, green, blue] = grout ? [131, 118, 103] : [93, 78, 68];
        variation = grout ? grain * 0.2 : tile * 2 + grain * 0.42;
      } else if (id === 'howeCeiling') {
        const seam = x % 64 < 2 || y % 64 < 2,
          hole = x % 4 === 2 && y % 4 === 2;
        [red, green, blue] = seam ? [130, 115, 92] : [211, 195, 170];
        variation = grain * 0.28 - (!seam && hole ? 19 : 0);
      } else if (id === 'howePerforated') {
        const hole =
          ((x % 8) - 3.5) ** 2 +
            (((y + (Math.floor(x / 8) % 2) * 4) % 8) - 3.5) ** 2 <
          5;
        [red, green, blue] = hole ? [69, 62, 54] : [155, 140, 116];
        variation = grain * 0.35;
      } else {
        [red, green, blue] = [174, 181, 184];
        variation = ((Math.imul(y + 1, 3349) >>> 5) % 27) - 13 + grain * 0.2;
      }
      bytes[offset] = red + variation;
      bytes[offset + 1] = green + variation;
      bytes[offset + 2] = blue + variation;
      bytes[offset + 3] = 255;
    }
  const texture = new THREE.DataTexture(bytes, size, size);
  texture.name = id;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return { ...style, texture };
}

export type HoweSign = 'howe-upper' | 'howe-paid' | 'howe-unpaid';

/** Retypeset the photographed destination panels from native text and arrows. */
export function drawHoweSign(c: CanvasRenderingContext2D, layout: HoweSign) {
  const label = (text: string, x: number, y: number, size: number) => {
    c.font = `600 ${size}px system-ui,sans-serif`;
    c.fillText(text, x, y);
  };
  const arrow = (x: number, y: number, turn: number) => {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.beginPath();
    c.lineWidth = 5;
    c.strokeStyle = c.fillStyle;
    c.moveTo(0, 25);
    c.lineTo(0, -21);
    c.moveTo(-11, -9);
    c.lineTo(0, -22);
    c.lineTo(11, -9);
    c.stroke();
    c.restore();
  };
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = layout === 'howe-upper' ? '#201d1a' : '#104787';
  c.fillRect(0, 0, 1024, 128);
  if (layout === 'howe-unpaid') {
    c.fillStyle = '#fff';
    arrow(49, 64, Math.PI);
    label('Expo Line', 86, 65, 53);
    label('Platforms 1 · 2', 410, 65, 45);
    return;
  }
  c.fillStyle = layout === 'howe-upper' ? '#e1ccb0' : '#f2eee7';
  c.fillRect(8, 10, 1008, 108);
  c.fillStyle = '#191a18';
  if (layout === 'howe-upper') {
    arrow(49, 61, -Math.PI / 2);
    label('Waterfront Centre', 88, 43, 38);
    label('Sinclair Centre', 88, 86, 38);
    arrow(459, 62, 0);
    c.fillRect(490, 10, 81, 108);
    c.fillStyle = '#f5eddc';
    label('Exit', 497, 65, 38);
    c.fillStyle = '#191a18';
    label('Howe Street', 589, 65, 43);
    label('Canada Place', 840, 44, 25);
    label('Convention Centre', 800, 85, 22);
  } else {
    c.fillStyle = '#104787';
    arrow(264, 60, Math.PI);
    c.fillRect(300, 10, 92, 108);
    c.fillStyle = '#fff';
    label('Exit', 311, 64, 40);
    c.fillStyle = '#222a30';
    label('Howe Street', 408, 31, 27);
    label('Canada Place', 408, 64, 27);
    label('Convention Centre', 408, 97, 25);
    label('Waterfront Centre', 698, 39, 27);
    label('Sinclair Centre', 698, 81, 27);
  }
}
