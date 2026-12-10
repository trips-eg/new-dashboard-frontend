import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';

/**
 * The delivery map of Trips Partners' zones_map.dart (DeliveryAreas «و», DeliveryZone «و٢», 10 Dec 2026), made here
 * without a map library: OpenStreetMap raster tiles placed by Web-Mercator maths, with an SVG layer on top for the
 * areas' borders and the rings around the branch, the branch itself, the corners of the shape being edited (they drag)
 * and, for «مكان الفرع وعنوانه», a pin that a click or a drag puts on the branch. Pan by dragging, zoom by the wheel or
 * the +/− buttons. The map fits what it shows whenever the areas change (zones_map.dart's _fit/_cover).
 */

/** A place on the map. */
export interface MapPoint {
  lat: number;
  lng: number;
}

/** One shape on the map: an area's border or a drawn zone; corners are [lat, lng]. */
export interface MapShape {
  points: number[][];
  color: string;
  label?: string | null;
  faded?: boolean;
}

/** Where a corner of the edited shape was dragged to. */
export interface MapCorner extends MapPoint {
  index: number;
}

const TILE = 256;
const MIN_ZOOM = 3;
const MAX_ZOOM = 19;
const FIT_MAX_ZOOM = 15;
const FIT_PADDING = 28;
const CAIRO: MapPoint = { lat: 30.0444, lng: 31.2357 };

/** World pixels of a point at [zoom] (256 px tiles). */
function project(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const size = TILE * Math.pow(2, zoom);
  const l = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const s = Math.sin((l * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size
  };
}

/** The point at world pixels [x], [y] of [zoom]. */
function unproject(x: number, y: number, zoom: number): MapPoint {
  const size = TILE * Math.pow(2, zoom);
  const lng = (x / size) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / size;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

/** A corner kept to 6 decimals (about 10 cm), as the app's pairOf. */
export function pairOf(p: MapPoint): number[] {
  return [+p.lat.toFixed(6), +p.lng.toFixed(6)];
}

/** Kilometres between two points (flat earth: right inside a city), as rideKmBetween. */
export function kmBetween(a: MapPoint, b: MapPoint): number {
  const x = (b.lng - a.lng) * 111.32 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const y = (b.lat - a.lat) * 110.54;
  return Math.sqrt(x * x + y * y);
}

/** The area of a shape in km² (shoelace on a flat earth), as rideAreaKm2. */
export function areaKm2(points: number[][]): number {
  if (points.length < 3) return 0;
  const lat0 = points.reduce((s, p) => s + p[0], 0) / points.length;
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  let sum = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += points[j][1] * kx * (points[i][0] * 110.54) - points[i][1] * kx * (points[j][0] * 110.54);
  }
  return Math.abs(sum / 2);
}

/** A circle of [km] around [center] as a border of [n] corners (rideAreaCircle). */
export function circleShape(center: MapPoint, km: number, n = 24): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    out.push(
      pairOf({
        lat: center.lat + (km / 110.54) * Math.cos(a),
        lng: center.lng + (km / (111.32 * Math.cos((center.lat * Math.PI) / 180))) * Math.sin(a)
      })
    );
  }
  return out;
}

/**
 * A border with at most [max] corners (Douglas–Peucker from [toleranceM] metres up, as rideAreaSimplify): a border
 * from OpenStreetMap has hundreds, and each corner is a handle on the map.
 */
export function simplifyShape(points: number[][], toleranceM = 15, max = 200): number[][] {
  if (points.length <= 4) return points;
  const lat0 = points[0][0];
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  const xy = points.map((p) => ({ x: p[1] * kx, y: p[0] * ky }));
  const off = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const f = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    return Math.hypot(a.x + dx * f - p.x, a.y + dy * f - p.y);
  };
  const keep = (tol: number): number[] => {
    const kept = new Array<boolean>(xy.length).fill(false);
    kept[0] = kept[xy.length - 1] = true;
    const stack: [number, number][] = [[0, xy.length - 1]];
    while (stack.length) {
      const [s, e] = stack.pop()!;
      let far = -1;
      let at = -1;
      for (let i = s + 1; i < e; i++) {
        const d = off(xy[i], xy[s], xy[e]);
        if (d > far) {
          far = d;
          at = i;
        }
      }
      if (at >= 0 && far > tol) {
        kept[at] = true;
        stack.push([s, at], [at, e]);
      }
    }
    return kept.map((k, i) => (k ? i : -1)).filter((i) => i >= 0);
  };
  let tol = toleranceM;
  let idx = keep(tol);
  while (idx.length > max) {
    tol *= 1.5;
    idx = keep(tol);
  }
  const out = idx.map((i) => points[i]);
  // a loop ends where it began: one corner for both
  if (out.length > 3 && kmBetween({ lat: out[0][0], lng: out[0][1] }, { lat: out[out.length - 1][0], lng: out[out.length - 1][1] }) < (toleranceM / 1000) * 2) out.pop();
  return out;
}

/** Where a new corner goes in a closed shape: after the corner that starts the side nearest to [p]. */
export function insertCorner(points: number[][], p: MapPoint): number[][] {
  const c = pairOf(p);
  if (points.length < 3) return [...points, c];
  const kx = Math.cos((p.lat * Math.PI) / 180);
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const ax = a[1] * kx, ay = a[0], bx = b[1] * kx, by = b[0], px = p.lng * kx, py = p.lat;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const f = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const d = Math.hypot(ax + dx * f - px, ay + dy * f - py);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const out = [...points];
  out.splice(best + 1, 0, c);
  return out;
}

// ---------------- areas by name (OpenStreetMap, as TRIPS Ride's zones) ----------------

/** An area found on the map by its name: its border, or (known only as a point) a circle of about its size. */
export interface MapAreaFound {
  name: string;
  /** The name alone («الزمالك»), without the city and the postcode. */
  short: string;
  points: number[][];
  center: MapPoint;
  approx: boolean;
}

/** About how far a place of this kind reaches (rideAreaPlaceRadiusKm). */
function placeRadiusKm(type: string): number {
  return ({ city: 6, town: 3, suburb: 1.5, borough: 1.5, district: 1.5, quarter: 1, village: 1 } as Record<string, number>)[type] ?? 0.5;
}

/** The outer ring of a GeoJSON Polygon, or of a MultiPolygon's largest part, as [lat, lng] corners. */
function ringOf(geo: any): number[][] {
  const ring = (r: unknown): number[][] =>
    Array.isArray(r) ? r.filter((p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number').map((p) => [p[1], p[0]]) : [];
  let rings: number[][][] = [];
  if (geo?.type === 'Polygon' && Array.isArray(geo.coordinates) && geo.coordinates.length) rings = [ring(geo.coordinates[0])];
  else if (geo?.type === 'MultiPolygon' && Array.isArray(geo.coordinates)) rings = geo.coordinates.filter((x: unknown) => Array.isArray(x) && x.length).map((x: unknown[]) => ring(x[0]));
  if (!rings.length) return [];
  const out = [...rings.reduce((a, b) => (areaKm2(b) > areaKm2(a) ? b : a))];
  if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out.length >= 3 ? out : [];
}

/** Nominatim's answers made into areas (rideAreaFoundFrom): real borders first, then circles for places known by a point. */
function foundFrom(results: unknown[]): MapAreaFound[] {
  const shapes: MapAreaFound[] = [];
  const approx: MapAreaFound[] = [];
  const names = new Set<string>();
  for (const e of results as any[]) {
    if (!e || typeof e !== 'object') continue;
    const kind = String(e.category ?? e.class ?? '');
    if (!['place', 'boundary', 'landuse', 'natural'].includes(kind)) continue;
    const name = String(e.display_name ?? '');
    const short = name.split(',')[0].trim();
    const lat = parseFloat(e.lat);
    const lng = parseFloat(e.lon);
    const points = ringOf(e.geojson);
    if (points.length >= 3) {
      if (areaKm2(points) < 0.05 || names.has(name)) continue;
      names.add(name);
      const lats = points.map((p) => p[0]);
      const lngs = points.map((p) => p[1]);
      const center = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
      shapes.push({ name, short, points: simplifyShape(points).map((p) => pairOf({ lat: p[0], lng: p[1] })), center, approx: false });
    } else if (kind === 'place' && !isNaN(lat) && !isNaN(lng) && !names.has('~' + name)) {
      names.add('~' + name);
      approx.push({ name, short, points: circleShape({ lat, lng }, placeRadiusKm(String(e.type ?? ''))), center: { lat, lng }, approx: true });
    }
  }
  return [...shapes, ...approx];
}

/** The other names the map often keeps an area's border under («مدينة الشيخ زايد», «جزيرة الزمالك»). */
function nameVariants(q: string): string[] {
  const t = q.trim();
  if (/[؀-ۿ]/.test(t)) return /^(مدينة|مدينه|جزيرة|جزيره|حي|قسم)\s/.test(t) ? [] : [`مدينة ${t}`, `جزيرة ${t}`];
  return /\b(city|island)\b/i.test(t) ? [] : [`${t} City`, `${t} Island`];
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Areas by name with their real borders from OpenStreetMap (rideAreaNominatim): searched only when asked, at most one
 * request a second (Nominatim's rule). When the map knows the area only as a point, it is looked up again under the
 * names its border is often kept by; failing those, the point comes back as a circle to adjust. [market] picks the
 * country (Egypt / Saudi Arabia).
 */
export async function findAreaOnMap(query: string, lang: string, market: string = 'Egypt'): Promise<MapAreaFound[]> {
  const country = market === 'SaudiArabia' ? 'sa' : 'eg';
  const search = async (q: string): Promise<MapAreaFound[]> => {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    const params: Record<string, string> = {
      q,
      format: 'jsonv2',
      polygon_geojson: '1',
      polygon_threshold: '0.0001',
      countrycodes: country,
      limit: '8',
      'accept-language': lang
    };
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`nominatim ${res.status}`);
    const data = await res.json();
    return foundFrom(Array.isArray(data) ? data : []);
  };
  const found = await search(query);
  if (found.some((f) => !f.approx)) return found;
  const point = found.find((f) => f.approx);
  for (const other of nameVariants(query)) {
    try {
      await pause(1100);
      const shapes = (await search(other)).filter((f) => !f.approx && (!point || near(f, point.center)));
      if (shapes.length) return [...shapes, ...found];
    } catch {
      // the next name, or the circle
    }
  }
  return found;
}

/** A border found under another name is the same area: around the point, or its middle within 3 km of it (rideAreaNear). */
function near(f: MapAreaFound, p: MapPoint): boolean {
  let inside = false;
  const s = f.points;
  for (let i = 0, j = s.length - 1; i < s.length; j = i++) {
    const [aLat, aLng] = s[i];
    const [bLat, bLng] = s[j];
    if (aLat > p.lat !== bLat > p.lat && p.lng < ((bLng - aLng) * (p.lat - aLat)) / (bLat - aLat) + aLng) inside = !inside;
  }
  return inside || kmBetween(f.center, p) <= 3;
}

interface Tile {
  key: string;
  src: string;
  left: number;
  top: number;
}

type Drag =
  | { kind: 'pan'; id: number; x: number; y: number; cx: number; cy: number; moved: boolean }
  | { kind: 'corner'; id: number; index: number; x: number; y: number; moved: boolean }
  | { kind: 'pin'; id: number; x: number; y: number; moved: boolean };

/** zones_map.dart's ZonesMap (and the pin of branch_place_screen.dart). */
@Component({
  selector: 'ts-rd-zones-map',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #box
      class="rdm"
      dir="ltr"
      [style.height.px]="height"
      [class.is-drawing]="drawing || picking"
      [class.is-panning]="drag?.kind === 'pan' && drag?.moved"
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerup)="up($event)"
      (pointercancel)="cancel($event)"
      (wheel)="wheel($event)"
      (dblclick)="dbl($event)"
    >
      <div class="rdm__tiles" aria-hidden="true">
        <img *ngFor="let t of tiles; trackBy: tileKey" [src]="t.src" [style.left.px]="t.left" [style.top.px]="t.top" alt="" draggable="false" />
      </div>
      <svg class="rdm__svg" *ngIf="width" [attr.width]="width" [attr.height]="height" [attr.viewBox]="'0 0 ' + width + ' ' + height" aria-hidden="true">
        <circle
          *ngFor="let r of ringsPx"
          [attr.cx]="r.x"
          [attr.cy]="r.y"
          [attr.r]="r.r"
          fill="#0ea5b7"
          fill-opacity="0.08"
          stroke="#0ea5b7"
          stroke-width="2"
        ></circle>
        <ng-container *ngFor="let s of shapesPx">
          <polygon
            *ngIf="s.n >= 3"
            [attr.points]="s.points"
            [attr.fill]="s.color"
            [attr.fill-opacity]="s.faded ? 0.06 : 0.16"
            [attr.stroke]="s.color"
            [attr.stroke-opacity]="s.faded ? 0.5 : 1"
            [attr.stroke-width]="s.faded ? 1.5 : 2.5"
            stroke-linejoin="round"
          ></polygon>
          <polyline *ngIf="s.n === 2 && s.edited" [attr.points]="s.points" fill="none" [attr.stroke]="s.color" stroke-width="2.5"></polyline>
        </ng-container>
      </svg>
      <ng-container *ngIf="width">
        <span
          *ngFor="let l of labelsPx"
          class="rdm__label"
          [style.left.px]="l.x"
          [style.top.px]="l.y"
          [style.border-color]="l.color"
          [class.is-faded]="l.faded"
          dir="auto"
          >{{ l.label }}</span
        >
        <span *ngIf="branchPx as b" class="rdm__branch" [style.left.px]="b.x" [style.top.px]="b.y"><i class="ti ti-building-store" aria-hidden="true"></i></span>
        <span
          *ngFor="let c of cornersPx; let i = index"
          class="rdm__corner"
          [attr.data-corner]="i"
          [class.is-dragging]="drag?.kind === 'corner' && $any(drag).index === i"
          [style.left.px]="c.x"
          [style.top.px]="c.y"
          [style.border-color]="c.color"
        ></span>
        <span *ngIf="pinPx as p" class="rdm__pin" data-pin="1" [class.is-dragging]="drag?.kind === 'pin'" [style.left.px]="p.x" [style.top.px]="p.y">
          <i class="ti ti-map-pin-filled" aria-hidden="true"></i>
        </span>
      </ng-container>
      <div class="rdm__over"><ng-content></ng-content></div>
      <div class="rdm__zoom">
        <button type="button" (pointerdown)="$event.stopPropagation()" (click)="zoomBy(1)" [disabled]="zoom >= maxZoom" [attr.aria-label]="'RD.mapZoomIn' | translate">
          <i class="ti ti-plus"></i>
        </button>
        <button type="button" (pointerdown)="$event.stopPropagation()" (click)="zoomBy(-1)" [disabled]="zoom <= minZoom" [attr.aria-label]="'RD.mapZoomOut' | translate">
          <i class="ti ti-minus"></i>
        </button>
        <button type="button" (pointerdown)="$event.stopPropagation()" (click)="fit(true)" [attr.aria-label]="'RD.mapFit' | translate">
          <i class="ti ti-focus-centered"></i>
        </button>
      </div>
      <div class="rdm__credit" (pointerdown)="$event.stopPropagation()">
        © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .rdm {
        position: relative; overflow: hidden; border-radius: 14px; background: #e8e4dc; border: 1px solid var(--ts-line);
        touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab; direction: ltr; text-align: left;
      }
      .rdm.is-panning { cursor: grabbing; }
      .rdm.is-drawing { cursor: crosshair; }
      .rdm__tiles { position: absolute; inset: 0; pointer-events: none; }
      .rdm__tiles img { position: absolute; width: 256px; height: 256px; max-width: none; user-select: none; -webkit-user-drag: none; }
      .rdm__svg { position: absolute; inset: 0; pointer-events: none; }
      .rdm__label {
        position: absolute; transform: translate(-50%, -50%); max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        padding: 2px 8px; border-radius: 99px; border: 1px solid; background: rgba(255, 255, 255, 0.92); color: var(--ts-ink);
        font-size: 12px; font-weight: 700; line-height: 1.4; pointer-events: none;
      }
      .rdm__label.is-faded { background: rgba(255, 255, 255, 0.7); opacity: 0.75; }
      .rdm__branch {
        position: absolute; width: 34px; height: 34px; transform: translate(-50%, -50%); border-radius: 50%; background: var(--ts-accent, #e8740f);
        color: #fff; display: grid; place-items: center; font-size: 18px; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.2); pointer-events: none;
      }
      .rdm__corner {
        position: absolute; width: 22px; height: 22px; transform: translate(-50%, -50%); border-radius: 50%; background: #fff; border: 3px solid;
        cursor: move; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25); touch-action: none;
      }
      .rdm__corner.is-dragging { width: 30px; height: 30px; }
      .rdm__pin {
        position: absolute; transform: translate(-50%, -100%); color: var(--ts-accent, #e8740f); font-size: 44px; line-height: 1; cursor: move;
        filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.3)); touch-action: none;
      }
      .rdm__pin.is-dragging { font-size: 50px; }
      .rdm__over { position: absolute; top: 10px; left: 10px; right: 52px; display: flex; justify-content: center; pointer-events: none; }
      .rdm__over:empty { display: none; }
      .rdm__zoom { position: absolute; top: 10px; right: 10px; display: flex; flex-direction: column; gap: 4px; }
      .rdm__zoom button {
        width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--ts-line); background: #fff; color: var(--ts-ink);
        display: grid; place-items: center; font-size: 18px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); cursor: pointer;
      }
      .rdm__zoom button:disabled { opacity: 0.45; cursor: default; }
      .rdm__credit {
        position: absolute; right: 0; bottom: 0; padding: 1px 6px; font-size: 11px; background: rgba(255, 255, 255, 0.85); color: #333;
        border-top-left-radius: 6px; cursor: default;
      }
      .rdm__credit a { color: #0b63c5; }
    `
  ]
})
export class RdZonesMapComponent implements OnChanges, AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);
  private readonly cd = inject(ChangeDetectorRef);
  @ViewChild('box', { static: true }) box!: ElementRef<HTMLDivElement>;

  /** The branch (the middle of the rings); Cairo when it has no pin yet. */
  @Input() center: MapPoint | null = null;
  /** Shows the branch at [center]. */
  @Input() showBranch = true;
  @Input() shapes: MapShape[] = [];
  /** Rings around [center], in km (smallest first). */
  @Input() rings: number[] = [];
  /** The shape in [shapes] whose corners drag. */
  @Input() editing: number | null = null;
  /** A click on the map adds a corner ((add)). */
  @Input() drawing = false;
  @Input() height = 260;
  /** The zoom before anything is fitted (and when there is nothing to fit). */
  @Input() initialZoom = 12;
  /** «مكان الفرع»: the pin (null: none yet); with [picking], a click puts it there and it drags. */
  @Input() pin: MapPoint | null = null;
  @Input() picking = false;

  @Output() corner = new EventEmitter<MapCorner>();
  @Output() add = new EventEmitter<MapPoint>();
  /** A corner double-clicked (or double-tapped): take it away. */
  @Output() removeCorner = new EventEmitter<number>();
  @Output() pinChange = new EventEmitter<MapPoint>();

  readonly minZoom = MIN_ZOOM;
  readonly maxZoom = MAX_ZOOM;
  width = 0;
  zoom = 12;
  /** The middle of the view in world pixels of [zoom]. */
  private cx = 0;
  private cy = 0;
  private placed = false;
  private cover = '';
  drag: Drag | null = null;
  private lastCornerTap: { index: number; at: number } | null = null;
  private wheelAt = 0;
  private observer?: ResizeObserver;

  tiles: Tile[] = [];
  ringsPx: { x: number; y: number; r: number }[] = [];
  shapesPx: { points: string; n: number; color: string; faded: boolean; edited: boolean }[] = [];
  labelsPx: { x: number; y: number; label: string; color: string; faded: boolean }[] = [];
  cornersPx: { x: number; y: number; color: string }[] = [];
  branchPx: { x: number; y: number } | null = null;
  pinPx: { x: number; y: number } | null = null;

  ngAfterViewInit(): void {
    const el = this.box.nativeElement;
    const measure = () =>
      this.zone.run(() => {
        const w = el.clientWidth;
        if (w === this.width) return;
        this.width = w;
        if (!this.placed) this.start();
        else this.render();
        this.cd.markForCheck();
      });
    // measured after this check (a change now would be one the check didn't see); the observer's first call does it
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(measure);
      this.observer.observe(el);
    } else setTimeout(measure);
  }

  ngOnChanges(ch: SimpleChanges): void {
    if (!this.placed) return;
    const cover = this.coverOf();
    // 10 Dec 2026 (zones_map.dart's _cover): an area that got its borders, or a ring, zooms the map out to show it;
    // never while a corner is moved or a shape drawn
    if (cover !== this.cover) {
      this.cover = cover;
      if (!this.drag && this.editing == null && !this.drawing) this.fit(false);
    }
    if (ch['height'] && !ch['height'].firstChange) this.cd.markForCheck();
    this.render();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  // ---------------- the view ----------------

  private get mid(): MapPoint {
    return this.center ?? CAIRO;
  }

  private start(): void {
    if (!this.width) return;
    this.placed = true;
    this.cover = this.coverOf();
    const fitted = this.fit(false);
    if (!fitted) this.moveTo(this.pin ?? this.mid, this.initialZoom);
  }

  /** What the shapes and rings cover, to tell when one gets borders. */
  private coverOf(): string {
    return [...this.shapes.map((s) => `${s.points.length}:${s.points[0] ?? ''}`), this.rings.join(','), this.center ? `${this.center.lat},${this.center.lng}` : ''].join('|');
  }

  private fitPoints(): MapPoint[] {
    const all: MapPoint[] = [];
    for (const s of this.shapes) for (const p of s.points) all.push({ lat: p[0], lng: p[1] });
    if (this.rings.length) {
      const km = Math.max(...this.rings);
      const m = this.mid;
      const dLng = km / (111.32 * Math.cos((m.lat * Math.PI) / 180));
      all.push({ lat: m.lat + km / 110.54, lng: m.lng }, { lat: m.lat - km / 110.54, lng: m.lng }, { lat: m.lat, lng: m.lng + dLng }, { lat: m.lat, lng: m.lng - dLng });
    }
    if (this.center && this.showBranch) all.push(this.center);
    return all;
  }

  /** Fits the shapes, the rings and the branch (28 px around, at most zoom 15); false when there is nothing to fit. */
  fit(always: boolean): boolean {
    if (!this.width) return false;
    const pts = this.fitPoints();
    if (pts.length < 2) {
      if (always) this.moveTo(this.pin ?? this.mid, this.pin ? 16 : this.initialZoom);
      return false;
    }
    let z = FIT_MAX_ZOOM;
    for (; z > MIN_ZOOM; z--) {
      const xs = pts.map((p) => project(p.lat, p.lng, z));
      const w = Math.max(...xs.map((p) => p.x)) - Math.min(...xs.map((p) => p.x));
      const h = Math.max(...xs.map((p) => p.y)) - Math.min(...xs.map((p) => p.y));
      if (w <= this.width - 2 * FIT_PADDING && h <= this.height - 2 * FIT_PADDING) break;
    }
    const xs = pts.map((p) => project(p.lat, p.lng, z));
    this.zoom = z;
    this.cx = (Math.max(...xs.map((p) => p.x)) + Math.min(...xs.map((p) => p.x))) / 2;
    this.cy = (Math.max(...xs.map((p) => p.y)) + Math.min(...xs.map((p) => p.y))) / 2;
    this.render();
    return true;
  }

  /** Centres the map on [p] at [zoom] (a found place, a pasted link). */
  moveTo(p: MapPoint, zoom = this.zoom): void {
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
    const w = project(p.lat, p.lng, this.zoom);
    this.cx = w.x;
    this.cy = w.y;
    this.render();
    this.cd.markForCheck();
  }

  zoomBy(step: number, sx = this.width / 2, sy = this.height / 2): void {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom + step));
    if (z === this.zoom || !this.width) return;
    const at = this.toPoint(sx, sy);
    this.zoom = z;
    const w = project(at.lat, at.lng, z);
    this.cx = w.x - (sx - this.width / 2);
    this.cy = w.y - (sy - this.height / 2);
    this.render();
  }

  /** The point under screen pixel [sx], [sy] of the map. */
  private toPoint(sx: number, sy: number): MapPoint {
    return unproject(this.cx + sx - this.width / 2, this.cy + sy - this.height / 2, this.zoom);
  }

  private toScreen(lat: number, lng: number): { x: number; y: number } {
    const w = project(lat, lng, this.zoom);
    return { x: w.x - this.cx + this.width / 2, y: w.y - this.cy + this.height / 2 };
  }

  private clampCenter(): void {
    const size = TILE * Math.pow(2, this.zoom);
    this.cx = Math.max(0, Math.min(size, this.cx));
    this.cy = Math.max(0, Math.min(size, this.cy));
  }

  /** Places the tiles and every shape for the current view. */
  private render(): void {
    if (!this.width) return;
    this.clampCenter();
    const z = this.zoom;
    const n = Math.pow(2, z);
    const left = this.cx - this.width / 2;
    const top = this.cy - this.height / 2;
    const tiles: Tile[] = [];
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + this.height) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + this.width) / TILE); tx++) {
        if (tx < 0 || tx >= n) continue;
        tiles.push({
          key: `${z}/${tx}/${ty}`,
          src: `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`,
          left: Math.round(tx * TILE - left),
          top: Math.round(ty * TILE - top)
        });
      }
    }
    this.tiles = tiles;

    const m = this.mid;
    const mPerPx = (156543.03392 * Math.cos((m.lat * Math.PI) / 180)) / n;
    const c = this.toScreen(m.lat, m.lng);
    this.ringsPx = [...this.rings]
      .filter((km) => km > 0)
      .sort((a, b) => b - a)
      .map((km) => ({ x: c.x, y: c.y, r: (km * 1000) / mPerPx }));
    this.branchPx = this.center && this.showBranch ? c : null;

    const edited = this.editing != null && this.editing >= 0 && this.editing < this.shapes.length ? this.editing : -1;
    this.shapesPx = this.shapes.map((s, i) => ({
      points: s.points.map((p) => this.toScreen(p[0], p[1])).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      n: s.points.length,
      color: s.color,
      faded: !!s.faded,
      edited: i === edited
    }));
    this.labelsPx = this.shapes
      .filter((s) => s.points.length >= 3 && (s.label ?? '').trim())
      .map((s) => {
        const lats = s.points.map((p) => p[0]);
        const lngs = s.points.map((p) => p[1]);
        const mid = this.toScreen((Math.min(...lats) + Math.max(...lats)) / 2, (Math.min(...lngs) + Math.max(...lngs)) / 2);
        return { x: mid.x, y: mid.y, label: s.label!.trim(), color: s.color, faded: !!s.faded };
      });
    this.cornersPx = edited >= 0 ? this.shapes[edited].points.map((p) => ({ ...this.toScreen(p[0], p[1]), color: this.shapes[edited].color })) : [];
    this.pinPx = this.pin ? this.toScreen(this.pin.lat, this.pin.lng) : null;
  }

  tileKey = (_: number, t: Tile) => t.key;

  // ---------------- pointers ----------------

  private local(e: PointerEvent | MouseEvent | WheelEvent): { x: number; y: number } {
    const r = this.box.nativeElement.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  down(e: PointerEvent): void {
    if (this.drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const target = e.target as HTMLElement;
    if (target.closest('a, button')) return;
    const at = this.local(e);
    const cornerEl = target.closest('[data-corner]') as HTMLElement | null;
    if (cornerEl && this.editing != null) {
      this.drag = { kind: 'corner', id: e.pointerId, index: +(cornerEl.dataset['corner'] ?? 0), x: at.x, y: at.y, moved: false };
    } else if (target.closest('[data-pin]') && this.picking) {
      this.drag = { kind: 'pin', id: e.pointerId, x: at.x, y: at.y, moved: false };
    } else {
      this.drag = { kind: 'pan', id: e.pointerId, x: at.x, y: at.y, cx: this.cx, cy: this.cy, moved: false };
    }
    try {
      this.box.nativeElement.setPointerCapture(e.pointerId);
    } catch {
      // an old browser: moves outside the map are lost, nothing else
    }
    e.preventDefault();
  }

  move(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const at = this.local(e);
    if (!d.moved && Math.hypot(at.x - d.x, at.y - d.y) < 4) return;
    d.moved = true;
    if (d.kind === 'pan') {
      this.cx = d.cx - (at.x - d.x);
      this.cy = d.cy - (at.y - d.y);
      this.render();
    } else if (d.kind === 'corner') {
      this.corner.emit({ index: d.index, ...this.toPoint(at.x, at.y) });
    } else {
      this.pinChange.emit(this.toPoint(at.x, at.y));
    }
  }

  up(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    const at = this.local(e);
    if (d.kind === 'pan' && !d.moved) {
      const p = this.toPoint(at.x, at.y);
      if (this.drawing) this.add.emit(p);
      else if (this.picking) this.pinChange.emit(p);
    } else if (d.kind === 'corner' && !d.moved) {
      // a second tap on the same corner takes it away
      const now = Date.now();
      if (this.lastCornerTap && this.lastCornerTap.index === d.index && now - this.lastCornerTap.at < 400) {
        this.lastCornerTap = null;
        this.removeCorner.emit(d.index);
      } else this.lastCornerTap = { index: d.index, at: now };
    }
    this.render();
  }

  cancel(e: PointerEvent): void {
    if (this.drag?.id === e.pointerId) this.drag = null;
    this.render();
  }

  wheel(e: WheelEvent): void {
    e.preventDefault();
    const now = Date.now();
    if (now - this.wheelAt < 160 || Math.abs(e.deltaY) < 1) return;
    this.wheelAt = now;
    const at = this.local(e);
    this.zoomBy(e.deltaY < 0 ? 1 : -1, at.x, at.y);
  }

  dbl(e: MouseEvent): void {
    if (this.drawing || this.picking || (e.target as HTMLElement).closest('a, button, [data-corner], [data-pin]')) return;
    const at = this.local(e);
    this.zoomBy(1, at.x, at.y);
  }
}
