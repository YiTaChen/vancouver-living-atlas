import { buildCloseCar, type CloseCar } from './street-close';
import type { StreetCarId } from '../street-car-specs';

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<StreetCarId>) => void;
  postMessage(data: CloseCar, transfer: Transferable[]): void;
};
scope.onmessage = ({ data }) => {
  const car = buildCloseCar(data);
  scope.postMessage(
    car,
    Object.values(car).map((a) => a.buffer),
  );
};
