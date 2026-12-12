import type { PedestrianRenderPose } from './city-life/pedestrian-renderer';
import type { CityEngine } from './engine';
import { VIEWS } from './types';
import { EventSchedule, type Programme, type Show } from './city-events-state';
import { BayFireworks } from './bay-fireworks';
import { BARGE, BARGE_YAW } from './bay-stage';
import { FestivalStage } from './bay-stage-view';
import { HolidayLights } from './holiday-lights';

import {
  HolidayPlaces,
  holidayBlocked,
  holidayVisitors,
  framingSails,
  visitHoliday,
  type HolidayStop,
} from './holiday-places';

export class CityEvents {
  readonly schedule = new EventSchedule();
  holiday = true;
  private last: number | null = null;
  private bay: BayFireworks | null = null;
  private readonly stage = new FestivalStage();
  private lights: HolidayLights | null = null;
  private places: HolidayPlaces;
  constructor(private city: CityEngine) {
    this.places = new HolidayPlaces(city);
    city.scene.add(this.stage.root);
  }
  holidayStop(stop: HolidayStop) {
    return this.holiday && visitHoliday(this.city, stop);
  }
  blocked(x: number, z: number, pad: number) {
    return (
      this.holiday && this.city.settings.buildings && holidayBlocked(x, z, pad)
    );
  }
  get viewingSails() {
    return this.holiday && framingSails(this.city);
  }
  addVisitors(poses: PedestrianRenderPose[], limit: number, now: number) {
    if (this.holiday && this.city.settings.buildings)
      holidayVisitors(this.city, poses, limit, now);
  }
  resetTimebase() {
    this.last = null;
  }
  watchBay(programme?: Programme | Show) {
    const city = this.city;
    if (city.settings.mode !== 'orbit' || city.disposed || city.placement?.mode)
      return false;
    const clock = city.clock;
    if (
      programme
        ? !this.schedule.replay(clock.calendarDay, clock.hour, programme)
        : !this.schedule.show &&
          !this.schedule.start(clock.calendarDay, clock.hour)
    )
      return false;
    city.fly({
      ...VIEWS.find((v) => v.id === 'english')!,
      coord: BARGE,
      targetHeight: 128,
      distance: Math.max(552, 854 / city.camera.aspect),
      azimuth: BARGE_YAW,
      elevation: 0.05,
    });
    return true;
  }
  update(now: number) {
    const city = this.city;
    if (
      document.hidden ||
      city.pageSuspended ||
      city.contextLost ||
      city.cabinDisplayActive
    ) {
      this.resetTimebase();
      return;
    }
    const dt = this.last === null ? 0 : Math.max(0, (now - this.last) / 1000);
    this.last = now;
    this.schedule.update(dt, city.clock.calendarDay, city.clock.hour);
    const show = this.schedule.show;
    if (this.bay && this.bay.show !== show) {
      this.bay.dispose();
      this.bay = null;
    }
    if (show) {
      if (!this.bay) {
        this.bay = new BayFireworks(show);
        city.scene.add(this.bay.dots);
      }
      this.bay.update(city.renderer.getPixelRatio());
    }
    const nearBay =
      city.camera.position.distanceToSquared(this.stage.root.position) <
      4100 * 4100;
    this.stage.root.visible = nearBay;
    if (nearBay)
      this.stage.update(this.bay, city.uniforms.night.value, now / 1000);
    if (!this.lights && this.holiday && city.detailedTrees) {
      this.lights = new HolidayLights(city);
    }
    this.lights?.update(this.holiday, now);
    this.places.update(this.holiday, now);
  }
  dispose() {
    this.bay?.dispose();
    this.stage.dispose();
    this.lights?.dispose();
    this.places.dispose();
  }
}
