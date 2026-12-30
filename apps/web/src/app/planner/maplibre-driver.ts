import { isPlacementSettling, isTouchGesture } from './touch-gesture';
import type {
  ExpressionSpecification,
  Map as MapLibreMap,
  Marker,
} from 'maplibre-gl';
import type { LngLat, MapLike } from '../core/map/map-factory';
import type {
  GhostSpec,
  LngLat3,
  MarkerSpec,
  PlannerMapDriver,
  PlannerMapHandlers,
} from './planner-map-driver';
import { accuracyCircle } from '../location/accuracy-circle';
import type { LocationFix } from '../location/geolocation';
import {
  gradesToGeoJson,
  routesToGeoJson,
  surfacesToGeoJson,
} from './route-geojson';
import {
  analyseLanes,
  directionToGeoJson,
  offsetLine,
  type Lane,
  type LaneAnalysis,
} from './route-direction';
import { PALETTE } from '../core/map/palette';
import { iconElement } from '../core/icons/icons';
import { SURFACE_CODES, SURFACE_COLORS } from './route-surface';

const SOURCE = 'planner-routes';
const ALTERNATIVE_CASING_LAYER = 'planner-routes-alternative-casing';
const SELECTED_CASING_LAYER = 'planner-routes-selected-casing';
const ALTERNATIVE_LAYER = 'planner-routes-alternative';
const SELECTED_LAYER = 'planner-routes-selected';
const SHADE_LAYER = 'planner-routes-shade';
const SURFACE_SOURCE = 'planner-surfaces';
const SURFACE_LAYER = 'planner-surfaces-line';
const GRADE_SOURCE = 'planner-grades';
const GRADE_LAYER = 'planner-grades-line';
const ARROW_SOURCE = 'planner-route-direction';
/** An arrow (→) along each lane of the route, on the side of the lane. */
const ARROW_LAYER = 'planner-route-arrows';
const ARROW_IMAGE = 'planner-route-arrow';
/** The number of the pass (1, 2, 3...) on a lane, a disc with the number in it. */
const PASS_SOURCE = 'planner-route-passes';
const PASS_LAYER = 'planner-route-passes';
const PASS_IMAGE = 'planner-route-pass-';
/**
 * How far (px) a lane is moved sideways at a zoom: a little over half the width of the route's
 * line, which keeps the lanes apart at every zoom.
 */
const LANE_OFFSETS: readonly (readonly [number, number])[] = [
  [8, 3],
  [14, 4.5],
  [19, 6.75],
];
function laneOffsetPixels(zoom: number): number {
  const [first] = LANE_OFFSETS;
  if (zoom <= first[0]) return first[1];
  for (let i = 1; i < LANE_OFFSETS.length; i++) {
    const [z0, px0] = LANE_OFFSETS[i - 1];
    const [z1, px1] = LANE_OFFSETS[i];
    if (zoom <= z1) return px0 + ((px1 - px0) * (zoom - z0)) / (z1 - z0);
  }
  return LANE_OFFSETS[LANE_OFFSETS.length - 1][1];
}
/** Passes beyond this one share the picture of the last. */
const MAX_PASS_IMAGE = 5;
const HIGHLIGHT_SOURCE = 'planner-highlight';
const HIGHLIGHT_LAYER = 'planner-highlight-line';
const PREVIEW_SOURCE = 'planner-preview';
const PREVIEW_LAYER = 'planner-preview-line';
const SAVED_TRACE_SOURCE = 'planner-saved-trace';
const SAVED_TRACE_LAYER = 'planner-saved-trace-line';
const ACCURACY_SOURCE = 'planner-location-accuracy';
const ACCURACY_FILL_LAYER = 'planner-location-accuracy-fill';
const ACCURACY_LINE_LAYER = 'planner-location-accuracy-line';
/** Zoom the view reaches when it first moves to the user (it never zooms out). */
const LOCATION_ZOOM = 15;
const PLACE_ZOOM = 14;

/**
 * Draws arrows on a 32 px canvas, white with a thin dark edge so that they read on the route line:
 * `rows` are the heights of the arrows, each pointing right or left. `null` where there is no
 * canvas (tests).
 */
function drawArrows(
  rows: readonly { y: number; right: boolean }[],
): ImageData | null {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  for (const { y, right } of rows) {
    const tail = right ? 3 : 29;
    const tip = right ? 29 : 3;
    const back = right ? 22 : 10;
    context.moveTo(tail, y);
    context.lineTo(tip, y);
    context.moveTo(back, y - 5);
    context.lineTo(tip, y);
    context.lineTo(back, y + 5);
  }
  context.strokeStyle = 'rgba(8, 51, 68, 0.75)';
  context.lineWidth = 4.5;
  context.stroke();
  context.strokeStyle = '#ffffff';
  context.lineWidth = 2;
  context.stroke();
  return context.getImageData(0, 0, size, size);
}

/** An arrow like the Unicode → , for a stretch ridden one way. */
const arrowImage = () => drawArrows([{ y: 16, right: true }]);

/** A white disc with a dark edge and the number of a pass in it. `null` where there is no canvas (tests). */
function passImage(pass: number): ImageData | null {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.beginPath();
  context.arc(16, 16, 12, 0, Math.PI * 2);
  context.fillStyle = '#ffffff';
  context.fill();
  context.strokeStyle = 'rgba(8, 51, 68, 0.85)';
  context.lineWidth = 2.5;
  context.stroke();
  context.fillStyle = '#083344';
  context.font = 'bold 17px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(pass), 16, 17);
  return context.getImageData(0, 0, size, size);
}

/** The circle of the accuracy as GeoJSON, empty without a fix. */
function accuracyData(fix: LocationFix | null): GeoJSON.GeoJSON {
  return fix
    ? accuracyCircle(fix.position, fix.accuracyMeters)
    : { type: 'FeatureCollection', features: [] };
}

/** Pixels around a click that still count as hitting an alternative route. */
const HIT_TOLERANCE = 6;
/** Space kept between the ghost of the next point and a marker, so that it never touches one. */
const GHOST_CLEARANCE_PX = 4;
/** A ghost that stops being valid stays this long, so that grazing a way's edge does not flicker. */
const GHOST_GRACE_MS = 150;
/** Resting this long where nothing can be placed says why, once. */
const GHOST_MESSAGE_DELAY_MS = 400;

/** Pixels the mouse must move after a click before the ghost of the next point shows. */
const GHOST_MOVE_PX = 30;

/**
 * Draws the planner on the real MapLibre map: draggable DOM markers and a GeoJSON source with two
 * line layers. MapLibre is imported on demand, like in {@link createMapLibreMap}.
 */
export async function createMapLibreDriver(
  mapLike: MapLike,
  handlers: PlannerMapHandlers,
): Promise<PlannerMapDriver> {
  const maplibre = await import('maplibre-gl');
  // The MapView creates a real MapLibre map: MapLike is only the narrow type tests can fake.
  const map = mapLike as unknown as MapLibreMap;

  if (!map.isStyleLoaded()) {
    await new Promise<void>((resolve) => map.once('load', () => resolve()));
  }

  let routes: LngLat3[][] = [];
  let selected = 0;
  let markers: Marker[] = [];
  let cursorMarker: Marker | null = null;
  let locationFix: LocationFix | null = null;
  let locationMarker: Marker | null = null;
  let ghostSpec: GhostSpec | null = null;
  let ghostMarker: Marker | null = null;
  let ghostElement: HTMLElement | null = null;
  // The ghost follows a mouse; a finger has no position to show before it touches.
  const finePointer =
    typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  let destroyed = false;
  let dragging = false;
  /** A marker is being dragged: MapLibre moves it, so the markers are not drawn again meanwhile. */
  let markerDrag = false;
  let specs: MarkerSpec[] = [];
  /** Markers asked for during a drag, drawn when it ends. */
  let deferred = false;
  let preview: LngLat3[] | null = null;
  let savedTrace: LngLat3[] | null = null;
  let highlight: LngLat3[] | null = null;
  let surfaceRoute: { geometry: LngLat3[]; surfaces: string } | null = null;
  let gradeRoute: { geometry: LngLat3[]; colourDescents: boolean } | null =
    null;

  /** Adds the source and layers. Idempotent: a new style (language change) removes them. */
  const ensureLayers = () => {
    if (destroyed || map.getSource(SOURCE)) return;
    // The accuracy circle goes under the routes, which are added right after it.
    map.addSource(ACCURACY_SOURCE, {
      type: 'geojson',
      data: accuracyData(locationFix),
    });
    map.addLayer({
      id: ACCURACY_FILL_LAYER,
      type: 'fill',
      source: ACCURACY_SOURCE,
      paint: { 'fill-color': PALETTE.location, 'fill-opacity': 0.14 },
    });
    map.addLayer({
      id: ACCURACY_LINE_LAYER,
      type: 'line',
      source: ACCURACY_SOURCE,
      paint: {
        'line-color': PALETTE.location,
        'line-opacity': 0.4,
        'line-width': 1,
      },
    });
    // The saved route under the one being edited: thin, grey and dashed, under every route line.
    map.addSource(SAVED_TRACE_SOURCE, {
      type: 'geojson',
      data: routesToGeoJson(savedTrace ? [savedTrace] : [], 0),
    });
    map.addLayer({
      id: SAVED_TRACE_LAYER,
      type: 'line',
      source: SAVED_TRACE_SOURCE,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': PALETTE.savedTrace,
        'line-width': 3,
        'line-dasharray': [2, 2],
      },
    });
    map.addSource(SOURCE, { type: 'geojson', data: routesToGeoJson([], 0) });
    // Each line has a white halo under it (its casing) and grows with the zoom: at a high zoom the
    // ways of the profile and the photos are drawn thick, and a thin grey line vanishes on them.
    // The selected route and its halo come after the alternatives, so they win where they overlap.
    const roundLine = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const widthAt = (small: number, large: number): ExpressionSpecification => [
      'interpolate',
      ['linear'],
      ['zoom'],
      8,
      small,
      14,
      large,
      19,
      large * 1.5,
    ];
    // A route that passes the same place twice is drawn in two lanes side by side: each piece
    // carries its `lane` (-1, 0 or 1) and is moved sideways by a little over half the width of
    // the route's line, which keeps the lines apart at every zoom.
    const laneOffset = (
      ['interpolate', ['linear'], ['zoom']] as unknown[]
    ).concat(
      LANE_OFFSETS.flatMap(([zoom, pixels]) => [
        zoom,
        ['*', ['get', 'lane'], pixels],
      ]),
    ) as unknown as ExpressionSpecification;
    // A route that passes the same place twice goes from a light to a dark shade, start to end
    // (`along`, from 0 to 1; -1 for a route that does not).
    const shade = [
      'case',
      ['<', ['get', 'along'], 0],
      PALETTE.route,
      [
        'interpolate',
        ['linear'],
        ['get', 'along'],
        0,
        PALETTE.routeStart,
        1,
        PALETTE.routeEnd,
      ],
    ] as unknown as ExpressionSpecification;
    map.addLayer({
      id: ALTERNATIVE_CASING_LAYER,
      type: 'line',
      source: SOURCE,
      filter: ['==', ['get', 'selected'], false],
      layout: roundLine,
      paint: {
        'line-color': PALETTE.routeCasing,
        'line-width': widthAt(5, 9),
      },
    });
    map.addLayer({
      id: ALTERNATIVE_LAYER,
      type: 'line',
      source: SOURCE,
      filter: ['==', ['get', 'selected'], false],
      layout: roundLine,
      paint: {
        'line-color': PALETTE.routeAlternative,
        'line-width': widthAt(3, 6),
      },
    });
    map.addLayer({
      id: SELECTED_CASING_LAYER,
      type: 'line',
      source: SOURCE,
      filter: ['==', ['get', 'selected'], true],
      layout: roundLine,
      paint: {
        'line-color': PALETTE.routeCasing,
        'line-width': widthAt(6, 10),
        'line-offset': laneOffset,
      },
    });
    map.addLayer({
      id: SELECTED_LAYER,
      type: 'line',
      source: SOURCE,
      filter: ['==', ['get', 'selected'], true],
      layout: roundLine,
      paint: {
        'line-color': shade,
        'line-width': widthAt(4, 7),
        'line-offset': laneOffset,
      },
    });
    map.addSource(SURFACE_SOURCE, {
      type: 'geojson',
      data: surfacesToGeoJson([], ''),
    });
    // Over the route's own line, under the stretch highlighted from the chart.
    map.addLayer({
      id: SURFACE_LAYER,
      type: 'line',
      source: SURFACE_SOURCE,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': [
          'match',
          ['get', 'code'],
          ...SURFACE_CODES.flatMap((code) => [code, SURFACE_COLORS[code]]),
          SURFACE_COLORS['?'],
        ] as unknown as ExpressionSpecification,
        'line-width': 6,
        'line-offset': laneOffset,
      },
    });
    map.addSource(GRADE_SOURCE, {
      type: 'geojson',
      data: gradesToGeoJson([], true),
    });
    // The same place as the surface: the user picks one of the two (or neither).
    map.addLayer({
      id: GRADE_LAYER,
      type: 'line',
      source: GRADE_SOURCE,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': [
          'step',
          ['get', 'band'],
          PALETTE.gradeLine[0],
          ...PALETTE.gradeLine.slice(1).flatMap((color, i) => [i + 1, color]),
        ] as unknown as ExpressionSpecification,
        'line-width': 6,
        'line-offset': laneOffset,
      },
    });
    // The same shade as a thin line over the colours of the surface and of the grade, which cover
    // the route's own line: only a route that has lanes has it.
    map.addLayer({
      id: SHADE_LAYER,
      type: 'line',
      source: SOURCE,
      filter: [
        'all',
        ['==', ['get', 'selected'], true],
        ['>=', ['get', 'along'], 0],
      ],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': shade,
        'line-width': 3,
        'line-offset': laneOffset,
      },
    });
    // Light arrows along the selected route, from a middle zoom on, each on the side of its lane.
    map.addSource(ARROW_SOURCE, {
      type: 'geojson',
      data: directionToGeoJson(
        routes[selected] ?? [],
        analysisOf(routes[selected] ?? []),
      ),
    });
    const image = map.hasImage(ARROW_IMAGE) ? null : arrowImage();
    if (image) map.addImage(ARROW_IMAGE, image, { pixelRatio: 2 });
    const arrowLayout = (image: string, spacing: number) =>
      ({
        'symbol-placement': 'line',
        'symbol-spacing': spacing,
        'icon-image': image,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 16, 1.6],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      }) as const;
    if (map.hasImage(ARROW_IMAGE)) {
      map.addLayer({
        id: ARROW_LAYER,
        type: 'symbol',
        source: ARROW_SOURCE,
        minzoom: 11,
        layout: {
          ...arrowLayout(ARROW_IMAGE, 90),
          // In the frame of the arrow, which turns with the line: down is the right of the way.
          // The offset grows with the icon, so this one matches the line's offset at every zoom.
          'icon-offset': [
            'case',
            ['==', ['get', 'lane'], 1],
            ['literal', [0, 3.3]],
            ['==', ['get', 'lane'], -1],
            ['literal', [0, -3.3]],
            ['literal', [0, 0]],
          ],
        } as never,
        paint: { 'icon-opacity': 0.9 },
      });
    }
    // The number of the pass, now and then along each lane (a stretch passed once has none).
    for (let pass = 1; pass <= MAX_PASS_IMAGE; pass++) {
      const name = PASS_IMAGE + pass;
      const picture = map.hasImage(name) ? null : passImage(pass);
      if (picture) map.addImage(name, picture, { pixelRatio: 2 });
    }
    if (map.hasImage(PASS_IMAGE + 1)) {
      // The lines of the lanes moved sideways by hand (see `passesData`): the style cannot move
      // an icon sideways without turning it with the line.
      map.addSource(PASS_SOURCE, { type: 'geojson', data: passesData() });
      map.addLayer({
        id: PASS_LAYER,
        type: 'symbol',
        source: PASS_SOURCE,
        minzoom: 13,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 360,
          'icon-image': [
            'concat',
            PASS_IMAGE,
            ['to-string', ['min', ['get', 'pass'], MAX_PASS_IMAGE]],
          ],
          'icon-size': 1.15,
          // The disc and its number are read from the bottom, as the screen is, even when the map
          // is turned.
          'icon-rotation-alignment': 'viewport',
          'icon-pitch-alignment': 'viewport',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        } as never,
        paint: { 'icon-opacity': 0.95 },
      });
    }
    map.addSource(HIGHLIGHT_SOURCE, {
      type: 'geojson',
      data: routesToGeoJson(highlight ? [highlight] : [], 0),
    });
    // Over the route, which keeps its colour either side of the stretch.
    map.addLayer({
      id: HIGHLIGHT_LAYER,
      type: 'line',
      source: HIGHLIGHT_SOURCE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': PALETTE.routeHighlight, 'line-width': 6 },
    });
    map.addSource(PREVIEW_SOURCE, {
      type: 'geojson',
      data: routesToGeoJson(preview ? [preview] : [], 0),
    });
    map.addLayer({
      id: PREVIEW_LAYER,
      type: 'line',
      source: PREVIEW_SOURCE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': PALETTE.routePreview,
        'line-width': 5,
        'line-opacity': 0.9,
      },
    });
    pushRoutes();
    pushSurfaces();
    pushGrades();
    pushStale();
  };

  /** The lanes of the last route asked for: the layers of one route all want the same ones. */
  let analysisFor: { geometry: LngLat3[]; analysis: LaneAnalysis } | null =
    null;
  const analysisOf = (geometry: LngLat3[]): LaneAnalysis => {
    if (analysisFor?.geometry !== geometry) {
      analysisFor = { geometry, analysis: analyseLanes(geometry) };
    }
    return analysisFor.analysis;
  };
  const lanesOf = (geometry: LngLat3[]): Lane[] => analysisOf(geometry).lanes;

  /**
   * The lanes of the selected route, each moved sideways by what the line is moved by on screen at
   * this zoom (pixels turned into meters): the numbers of the passes sit on them.
   */
  const passesData = (): GeoJSON.FeatureCollection => {
    const geometry = routes[selected] ?? [];
    const zoom = map.getZoom();
    const latitude = geometry[0]?.[1] ?? 0;
    const metersPerPixel =
      (78_271.517 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom;
    const shift = laneOffsetPixels(zoom) * metersPerPixel;
    const lanes = directionToGeoJson(geometry, analysisOf(geometry));
    return {
      type: 'FeatureCollection',
      features: lanes.features
        .filter((feature) => feature.properties.lane !== 0)
        .map((feature) => ({
          ...feature,
          geometry: {
            type: 'LineString',
            coordinates: offsetLine(
              feature.geometry.coordinates as LngLat3[],
              feature.properties.lane * shift,
            ),
          },
        })),
    };
  };

  const pushPasses = () => {
    const source = map.getSource(PASS_SOURCE) as
      { setData(data: unknown): void } | undefined;
    source?.setData(passesData());
  };

  /** The routes are faded while a computation that takes a while is under way. */
  let stale = false;
  // A route only looked at: no click, drag, menu or ghost, and the markers stay where they are.
  let locked = false;
  const STALE_OPACITY = 0.4;
  const pushStale = () => {
    for (const id of [
      SELECTED_LAYER,
      SELECTED_CASING_LAYER,
      ALTERNATIVE_LAYER,
      ALTERNATIVE_CASING_LAYER,
      SURFACE_LAYER,
      GRADE_LAYER,
      SHADE_LAYER,
    ]) {
      if (map.getLayer(id)) {
        map.setPaintProperty(id, 'line-opacity', stale ? STALE_OPACITY : 1);
      }
    }
    for (const id of [ARROW_LAYER, PASS_LAYER]) {
      if (map.getLayer(id)) {
        map.setPaintProperty(id, 'icon-opacity', stale ? STALE_OPACITY : 0.9);
      }
    }
  };

  const pushSurfaces = () => {
    const source = map.getSource(SURFACE_SOURCE) as
      { setData(data: unknown): void } | undefined;
    source?.setData(
      surfaceRoute
        ? surfacesToGeoJson(
            surfaceRoute.geometry,
            surfaceRoute.surfaces,
            lanesOf(surfaceRoute.geometry),
          )
        : surfacesToGeoJson([], ''),
    );
  };

  const pushGrades = () => {
    const source = map.getSource(GRADE_SOURCE) as
      { setData(data: unknown): void } | undefined;
    source?.setData(
      gradeRoute
        ? gradesToGeoJson(
            gradeRoute.geometry,
            gradeRoute.colourDescents,
            lanesOf(gradeRoute.geometry),
          )
        : gradesToGeoJson([], true),
    );
  };

  const pushSavedTrace = () => {
    const source = map.getSource(SAVED_TRACE_SOURCE) as
      { setData(data: unknown): void } | undefined;
    source?.setData(routesToGeoJson(savedTrace ? [savedTrace] : [], 0));
  };

  const pushPreview = () => {
    const source = map.getSource(PREVIEW_SOURCE) as
      { setData(data: unknown): void } | undefined;
    source?.setData(routesToGeoJson(preview ? [preview] : [], 0));
  };

  const pushHighlight = () => {
    const source = map.getSource(HIGHLIGHT_SOURCE) as
      { setData(data: unknown): void } | undefined;
    source?.setData(routesToGeoJson(highlight ? [highlight] : [], 0));
  };

  const pushRoutes = () => {
    const source = map.getSource(SOURCE) as
      { setData(data: unknown): void } | undefined;
    source?.setData(
      routesToGeoJson(routes, selected, lanesOf(routes[selected] ?? [])),
    );
    const arrows = map.getSource(ARROW_SOURCE) as
      { setData(data: unknown): void } | undefined;
    arrows?.setData(
      directionToGeoJson(
        routes[selected] ?? [],
        analysisOf(routes[selected] ?? []),
      ),
    );
    pushPasses();
  };

  const onStyleData = () => ensureLayers();
  // The lanes of the numbers are moved in meters, which are worth more or fewer pixels at each zoom.
  const onZoomEnd = () => pushPasses();
  map.on('zoomend', onZoomEnd);

  // On a touch screen a point needs a long press: a tap is how a finger starts a pan, a pinch or a
  // scroll, and it put points where none was wanted. The last touch tells where a gesture comes from.
  let lastTouchAt = Number.NEGATIVE_INFINITY;
  /** When a long press last put a point: the report of the same press that comes next is ignored. */
  let placedAt = Number.NEGATIVE_INFINITY;
  const noteTouch = () => (lastTouchAt = Date.now());
  map.on('touchstart', noteTouch);
  const onClick = (event: {
    point: { x: number; y: number };
    lngLat: { lng: number; lat: number };
  }) => {
    if (suppressClick) return;
    // A marker lies over the map: its own handlers deal with the click.
    const target = (event as { originalEvent?: MouseEvent }).originalEvent
      ?.target as Element | null | undefined;
    if (target?.closest?.('.planner-marker')) return;
    const { x, y } = event.point;
    const hits = map.getLayer(ALTERNATIVE_LAYER)
      ? map.queryRenderedFeatures(
          [
            [x - HIT_TOLERANCE, y - HIT_TOLERANCE],
            [x + HIT_TOLERANCE, y + HIT_TOLERANCE],
          ],
          { layers: [ALTERNATIVE_LAYER] },
        )
      : [];
    if (hits.length > 0) {
      handlers.onSelectRoute(Number(hits[0].properties?.['index']));
    } else if (!locked && !isTouchGesture(lastTouchAt, Date.now())) {
      handlers.onClick([event.lngLat.lng, event.lngLat.lat]);
    }
  };

  /**
   * The cursor on the map says what a click does: a cross where it creates a point (the ghost is
   * shown), a pointer on the selected route (see `styles.scss`), the usual hand elsewhere.
   */
  const setAiming = (aiming: boolean) =>
    map.getCanvasContainer().classList.toggle('planner-aiming', aiming);

  let graceTimer: ReturnType<typeof setTimeout> | null = null;
  let messageTimer: ReturnType<typeof setTimeout> | null = null;
  let ghostText: HTMLElement | null = null;

  const clearGhostTimers = () => {
    if (graceTimer) clearTimeout(graceTimer);
    if (messageTimer) clearTimeout(messageTimer);
    graceTimer = messageTimer = null;
  };

  const hideGhost = () => {
    clearGhostTimers();
    if (ghostElement) {
      ghostElement.style.display = 'none';
      ghostElement.classList.remove('planner-ghost--refused');
    }
    if (ghostText && ghostSpec) ghostText.textContent = ghostSpec.text;
    setAiming(false);
  };

  /**
   * The pointer is where no point can be placed: no ghost and no cross, so the map says plainly
   * that a click does nothing. A ghost that was valid a moment ago stays a short while (grazing the
   * edge of a way must not flicker), and a pointer that rests here is told why, once.
   */
  const refuseAt = (lngLat: { lng: number; lat: number }) => {
    if (!ghostElement || !ghostMarker || !ghostSpec) return;
    if (ghostElement.classList.contains('planner-ghost--refused')) {
      // The message is for a pointer at rest: it goes as soon as the pointer moves.
      hideGhost();
    }
    if (messageTimer) clearTimeout(messageTimer);
    const spec = ghostSpec;
    messageTimer = setTimeout(() => {
      messageTimer = null;
      if (!ghostElement || !ghostMarker || !ghostText) return;
      ghostElement.classList.add('planner-ghost--refused');
      ghostText.textContent = spec.refusedText;
      ghostMarker.setLngLat([lngLat.lng, lngLat.lat]);
      ghostElement.style.display = '';
      setAiming(false);
    }, GHOST_MESSAGE_DELAY_MS);
    if (ghostElement.style.display === 'none') {
      setAiming(false);
    } else if (!graceTimer) {
      graceTimer = setTimeout(() => {
        graceTimer = null;
        if (ghostElement) ghostElement.style.display = 'none';
        setAiming(false);
      }, GHOST_GRACE_MS);
    }
  };

  // Where the last click was: the ghost of the next point waits for a short move away from it.
  let clickedAt: { x: number; y: number } | null = null;
  map.on('click', (event: { point: { x: number; y: number } }) => {
    clickedAt = { x: event.point.x, y: event.point.y };
    if (ghostElement) ghostElement.style.display = 'none';
  });

  /** Moves the ghost under the pointer, unless it is over a marker or an alternative route. */
  const moveGhost = (event: {
    point: { x: number; y: number };
    lngLat: { lng: number; lat: number };
    originalEvent?: MouseEvent;
  }) => {
    if (locked) {
      hideGhost();
      return;
    }
    if (!ghostSpec || !finePointer || !ghostMarker || !ghostElement) return;
    // The marker being dragged trails the pointer: no ghost of the next point meanwhile.
    if (dragging) {
      hideGhost();
      return;
    }
    const target = event.originalEvent?.target as Element | null | undefined;
    if (target?.closest?.('.planner-marker')) {
      hideGhost();
      return;
    }
    const { x, y } = event.point;
    if (clickedAt) {
      if (Math.hypot(x - clickedAt.x, y - clickedAt.y) < GHOST_MOVE_PX) return;
      clickedAt = null;
    }
    const overAlternative =
      !!map.getLayer(ALTERNATIVE_LAYER) &&
      map.queryRenderedFeatures(
        [
          [x - HIT_TOLERANCE, y - HIT_TOLERANCE],
          [x + HIT_TOLERANCE, y + HIT_TOLERANCE],
        ],
        { layers: [ALTERNATIVE_LAYER] },
      ).length > 0;
    if (overAlternative) {
      hideGhost();
      return;
    }
    const landing = handlers.ghostAt([event.lngLat.lng, event.lngLat.lat]);
    if (landing.refused) {
      refuseAt(event.lngLat);
      return;
    }
    // A place to click: the ghost is back (or stays), the refusal timers are over.
    clearGhostTimers();
    ghostElement.classList.remove('planner-ghost--refused');
    if (ghostText) ghostText.textContent = ghostSpec.text;
    ghostElement.style.display = '';
    // The ghost sits where the point would land (on the nearest way, for a profile that needs one),
    // to the right of it: a ghost that would cover a marker (the number of a stop) is not shown,
    // whether or not the pointer itself is on that marker yet.
    const at = map.project(landing.point);
    const box = map.getContainer().getBoundingClientRect();
    const ghostLeft = box.left + at.x + 16;
    const ghostTop = box.top + at.y - ghostElement.offsetHeight / 2;
    const ghostRight = ghostLeft + ghostElement.offsetWidth;
    const ghostBottom = ghostTop + ghostElement.offsetHeight;
    for (const marker of container.querySelectorAll<HTMLElement>(
      '.planner-marker:not(.planner-ghost__dot)',
    )) {
      const m = marker.getBoundingClientRect();
      if (
        m.right > ghostLeft - GHOST_CLEARANCE_PX &&
        m.left < ghostRight + GHOST_CLEARANCE_PX &&
        m.bottom > ghostTop - GHOST_CLEARANCE_PX &&
        m.top < ghostBottom + GHOST_CLEARANCE_PX
      ) {
        hideGhost();
        return;
      }
    }
    setAiming(true);
    ghostMarker.setLngLat(landing.point);
  };
  const container = map.getCanvasContainer();
  container.addEventListener('mouseleave', hideGhost);
  // A marker lies over the map and the map hears nothing from it: the ghost is hidden as the pointer
  // gets onto one (it comes back with the next move over the map itself).
  container.addEventListener('mouseover', (event) => {
    if ((event.target as Element | null)?.closest?.('.planner-marker'))
      hideGhost();
  });
  map.on('mousemove', moveGhost);

  /**
   * Dragging the selected route drops a waypoint where the user lets go. The press is claimed
   * from the map only when it starts on the route; a press that does not move stays a click.
   */
  const DRAG_THRESHOLD = 6;
  /** As long as MapLibre's own long press (500 ms), so the two feel alike. */
  const ROUTE_LONG_PRESS_MS = 500;
  const TOUCH_TOLERANCE = 14;
  let routeDrag: {
    from: LngLat;
    x: number;
    y: number;
    last: LngLat;
    marker: Marker | null;
  } | null = null;
  let suppressClick = false;
  /**
   * A finger on the route is claimed for a drag, which keeps MapLibre from arming its own long
   * press: this timer is the long press of that case (a stop is put beside the route as often as
   * anywhere else).
   */
  let routePressTimer: ReturnType<typeof setTimeout> | undefined;
  const clearRoutePress = () => {
    clearTimeout(routePressTimer);
    routePressTimer = undefined;
  };

  /** Stops following the pointer; gives back the drag that was in progress, if any. */
  const releaseRouteDrag = () => {
    clearRoutePress();
    const drag = routeDrag;
    routeDrag = null;
    if (!drag) return null;
    map.off('mousemove', moveRouteDrag);
    map.off('touchmove', moveRouteDrag);
    map.off('mouseup', endRouteDrag);
    map.off('touchend', endRouteDrag);
    map.off('touchcancel', endRouteDrag);
    drag.marker?.remove();
    if (drag.marker) {
      // The click that follows the drop must not add a point on top of the inserted one.
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 50);
    }
    return drag;
  };

  const endRouteDrag = () => {
    const drag = releaseRouteDrag();
    if (!drag?.marker) return;
    handlers.onInsertPoint(drag.from, drag.last);
    queueMicrotask(drawDeferred);
  };

  const moveRouteDrag = (event: {
    point: { x: number; y: number };
    lngLat: { lng: number; lat: number };
  }) => {
    const drag = routeDrag;
    if (!drag) return;
    drag.last = [event.lngLat.lng, event.lngLat.lat];
    const moved = Math.hypot(event.point.x - drag.x, event.point.y - drag.y);
    if (!drag.marker && moved < DRAG_THRESHOLD) return;
    if (!drag.marker) {
      clearRoutePress();
      const element = document.createElement('div');
      element.className =
        'planner-marker planner-marker--waypoint planner-marker--dragging';
      element.setAttribute('aria-hidden', 'true');
      drag.marker = new maplibre.Marker({ element })
        .setLngLat(drag.last)
        .addTo(map);
      hideGhost();
      handlers.onDragStart();
    }
    drag.marker.setLngLat(drag.last);
    handlers.onDragInsert(drag.from, drag.last);
  };

  const startRouteDrag = (event: {
    type: string;
    point: { x: number; y: number };
    lngLat: { lng: number; lat: number };
    originalEvent?: MouseEvent | TouchEvent;
    preventDefault(): void;
  }) => {
    if (locked || routeDrag || !map.getLayer(SELECTED_LAYER)) return;
    const touch = event.type === 'touchstart';
    if (touch && (event.originalEvent as TouchEvent).touches?.length > 1)
      return;
    const target = event.originalEvent?.target as Element | null | undefined;
    if (target?.closest?.('.planner-marker')) return;
    const { x, y } = event.point;
    const tolerance = touch ? TOUCH_TOLERANCE : HIT_TOLERANCE;
    const onRoute =
      map.queryRenderedFeatures(
        [
          [x - tolerance, y - tolerance],
          [x + tolerance, y + tolerance],
        ],
        { layers: [SELECTED_LAYER] },
      ).length > 0;
    if (!onRoute) return;
    // Keeps the map from panning while the route is being dragged.
    event.preventDefault();
    const from: LngLat = [event.lngLat.lng, event.lngLat.lat];
    routeDrag = { from, x, y, last: from, marker: null };
    map.on('mousemove', moveRouteDrag);
    map.on('touchmove', moveRouteDrag);
    map.on('mouseup', endRouteDrag);
    map.on('touchend', endRouteDrag);
    map.on('touchcancel', endRouteDrag);
    if (touch) {
      routePressTimer = setTimeout(() => {
        routePressTimer = undefined;
        const drag = routeDrag;
        // Still on the spot: a long press, not the start of a drag.
        if (!drag || drag.marker) return;
        releaseRouteDrag();
        placeByLongPress(drag.from);
      }, ROUTE_LONG_PRESS_MS);
    }
  };
  map.on('mousedown', startRouteDrag);
  map.on('touchstart', startRouteDrag);

  /**
   * Right click, or long press on a touch screen (MapLibre reports both as a context menu): the
   * menu to place a point. A route press that turns into a long press is not a drag.
   */
  const LONG_PRESS_MS = 600;

  /**
   * A long press with a finger puts the next point, like a click with a mouse (the right click
   * keeps its menu). A short vibration, where the device has one, says it was taken. The same
   * press reporting itself a second time does nothing.
   */
  const placeByLongPress = (at: LngLat) => {
    if (isPlacementSettling(placedAt, Date.now())) return;
    placedAt = Date.now();
    navigator.vibrate?.(25);
    handlers.onClick(at);
  };
  const onContextMenu = (event: {
    point: { x: number; y: number };
    lngLat: { lng: number; lat: number };
    originalEvent?: MouseEvent;
  }) => {
    const target = event.originalEvent?.target as Element | null | undefined;
    if (target?.closest?.('.planner-marker')) return;
    if (locked) return;
    event.originalEvent?.preventDefault();
    endRouteDrag();
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 400);
    if (isTouchGesture(lastTouchAt, Date.now())) {
      placeByLongPress([event.lngLat.lng, event.lngLat.lat]);
      return;
    }
    handlers.onContextMenu([event.lngLat.lng, event.lngLat.lat], event.point);
  };
  map.on('contextmenu', onContextMenu);

  /** Hovering the selected route tells the planner where, to show the point on the profile. */
  let hovering = false;
  const onMouseMove = (event: {
    point: { x: number; y: number };
    lngLat: { lng: number; lat: number };
  }) => {
    const { x, y } = event.point;
    const hit =
      !!map.getLayer(SELECTED_LAYER) &&
      map.queryRenderedFeatures(
        [
          [x - HIT_TOLERANCE, y - HIT_TOLERANCE],
          [x + HIT_TOLERANCE, y + HIT_TOLERANCE],
        ],
        { layers: [SELECTED_LAYER] },
      ).length > 0;
    map.getCanvasContainer().classList.toggle('planner-on-route', hit);
    if (hit) {
      hovering = true;
      handlers.onHoverRoute([event.lngLat.lng, event.lngLat.lat]);
    } else if (hovering) {
      hovering = false;
      handlers.onHoverRoute(null);
    }
  };

  map.on('styledata', onStyleData);
  map.on('click', onClick);
  map.on('mousemove', onMouseMove);
  ensureLayers();

  /** Right click and long press may both report the same gesture: ask for the menu only once. */
  let menuAskedAt = 0;
  const requestPointMenu = (index: number) => {
    if (locked) return;
    if (Date.now() - menuAskedAt < 800) return;
    // The marker just put by a long press lies under the finger: the browser's own context menu of
    // that press must not open the menu of that marker.
    if (isPlacementSettling(placedAt, Date.now())) return;
    const spec = specs[index];
    if (!spec) return;
    menuAskedAt = Date.now();
    const { x, y } = map.project(spec.lngLat);
    handlers.onPointMenu(index, { x, y });
  };

  const clearMarkers = () => {
    markers.forEach((marker) => marker.remove());
    markers = [];
  };

  /** Draws the markers asked for while a drag was in progress. */
  const drawDeferred = () => {
    if (!deferred || destroyed) return;
    deferred = false;
    drawMarkers();
  };

  const drawMarkers = () => {
    clearMarkers();
    markers = specs.map((spec, index) => {
      const element = document.createElement('div');
      element.className = `planner-marker planner-marker--${spec.role}${spec.loop ? ' planner-marker--loop' : ''}`;
      element.textContent = spec.label;
      if (spec.closable) {
        // The start marker invites to close the loop: it grows under the pointer (the magnet).
        element.classList.add('planner-marker--closable');
        element.dataset['hint'] = spec.closable;
        element.setAttribute('role', 'button');
        element.setAttribute(
          'aria-label',
          `${spec.ariaLabel}: ${spec.closable}`,
        );
        element.addEventListener('click', (event) => {
          event.stopPropagation();
          if (!dragging) handlers.onCloseLoop();
        });
      } else {
        element.setAttribute('role', 'img');
        element.setAttribute('aria-label', spec.ariaLabel);
      }
      if (spec.finish) {
        // The bubble of an open route: it must not start a drag, a long press or a click on the map.
        const bubble = document.createElement('button');
        bubble.type = 'button';
        bubble.className = 'planner-marker__finish';
        bubble.textContent = spec.finish;
        for (const type of [
          'mousedown',
          'touchstart',
          'pointerdown',
          'contextmenu',
          'dblclick',
        ]) {
          bubble.addEventListener(type, (event) => event.stopPropagation(), {
            passive: true,
          });
        }
        bubble.addEventListener('click', (event) => {
          event.stopPropagation();
          handlers.onFinish();
        });
        element.append(bubble);
      }
      // Right click opens the menu of the point (the panel has a remove button too).
      element.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        requestPointMenu(index);
      });
      // Long press opens it on a touch screen (see the map's own long press above).
      let markerPress: ReturnType<typeof setTimeout> | undefined;
      const stopPress = () => {
        clearTimeout(markerPress);
        markerPress = undefined;
      };
      element.addEventListener(
        'touchstart',
        () => {
          stopPress();
          markerPress = setTimeout(() => {
            markerPress = undefined;
            if (!dragging) requestPointMenu(index);
          }, LONG_PRESS_MS);
        },
        { passive: true },
      );
      element.addEventListener('touchmove', stopPress, { passive: true });
      element.addEventListener('touchend', stopPress);
      element.addEventListener('touchcancel', stopPress);
      const marker = new maplibre.Marker({
        element,
        draggable: !locked,
        clickTolerance: 5,
      })
        .setLngLat(spec.lngLat)
        .addTo(map);
      marker.on('dragstart', () => {
        dragging = true;
        markerDrag = true;
        hideGhost();
        handlers.onDragStart();
      });
      marker.on('drag', () => {
        const { lng, lat } = marker.getLngLat();
        handlers.onDragPoint(index, [lng, lat] as LngLat);
      });
      marker.on('dragend', () => {
        // The click that ends a drag must not count as a click on the marker.
        setTimeout(() => (dragging = false), 0);
        markerDrag = false;
        const { lng, lat } = marker.getLngLat();
        handlers.onMovePoint(index, [lng, lat] as LngLat);
        queueMicrotask(drawDeferred);
      });
      return marker;
    });
  };

  /** The width the side panel covers; the planner updates it when the user resizes the panel. */
  let sideInset = 340;
  /** The left padding for a map `width` wide: the whole panel, but always some map left to see. */
  const leftPadding = (width: number) =>
    Math.max(Math.round(width / 3), Math.min(sideInset, width - 240));

  /** Shows all of `coordinates`, clear of the panel (a side panel, or the bottom sheet on a phone). */
  const fitTo = (
    coordinates: readonly (readonly number[])[],
    duration: number,
  ) => {
    if (coordinates.length === 0) return;
    const bounds = new maplibre.LngLatBounds();
    for (const [lon, lat] of coordinates) bounds.extend([lon, lat]);
    const width = map.getContainer().clientWidth;
    // On a phone the panel is a bottom sheet (open or not): leave room under the route instead.
    const phone = width <= 640;
    map.fitBounds(bounds, {
      padding: phone
        ? { top: 50, bottom: 260, right: 40, left: 40 }
        : {
            top: 50,
            bottom: 50,
            right: 50,
            left: leftPadding(width),
          },
      duration,
      maxZoom: 16,
    });
  };

  return {
    setMarkers(next: MarkerSpec[]) {
      specs = next;
      // The route changes under a drag: drawing the markers again would end it.
      if (markerDrag || routeDrag?.marker) deferred = true;
      else drawMarkers();
    },
    metersPerPixel(at: LngLat) {
      // MapLibre draws the world on 512 px at zoom 0.
      return (
        (40_075_016.686 * Math.cos((at[1] * Math.PI) / 180)) /
        (512 * 2 ** map.getZoom())
      );
    },
    cancelDrag() {
      releaseRouteDrag();
      if (markerDrag) {
        markerDrag = false;
        setTimeout(() => (dragging = false), 0);
      }
      // Removing the marker being dragged is what makes MapLibre let go of it.
      deferred = false;
      drawMarkers();
    },
    setRoutes(next: LngLat3[][], nextSelected: number) {
      routes = next;
      selected = nextSelected;
      pushRoutes();
    },
    setLocked(next: boolean) {
      if (locked === next) return;
      locked = next;
      hideGhost();
      drawMarkers();
    },
    setStale(next: boolean) {
      stale = next;
      pushStale();
    },
    setGrades(geometry: LngLat3[] | null, colourDescents: boolean) {
      gradeRoute = geometry ? { geometry, colourDescents } : null;
      pushGrades();
    },
    setSurfaces(geometry: LngLat3[] | null, surfaces: string | null) {
      surfaceRoute =
        geometry && surfaces !== null ? { geometry, surfaces } : null;
      pushSurfaces();
    },
    setSavedTrace(geometry: LngLat3[] | null) {
      savedTrace = geometry;
      pushSavedTrace();
    },
    setPreview(geometry: LngLat3[] | null) {
      preview = geometry;
      pushPreview();
    },
    setHighlight(geometry: LngLat3[] | null) {
      highlight = geometry;
      pushHighlight();
    },
    setSideInset(pixels: number) {
      sideInset = pixels;
    },
    fitRoute(geometry: LngLat3[], animate = false) {
      fitTo(geometry, animate ? 600 : 0);
    },
    fitPoints(points: LngLat[]) {
      fitTo(points, 500);
    },
    centerOn(point: LngLat) {
      const width = map.getContainer().clientWidth;
      map.easeTo({
        center: point,
        zoom: Math.max(map.getZoom(), PLACE_ZOOM),
        padding: { left: leftPadding(width) },
        duration: 600,
      });
    },
    setGhost(spec: GhostSpec | null) {
      ghostSpec = spec;
      if (!spec || !finePointer) {
        ghostMarker?.remove();
        ghostMarker = null;
        ghostElement = null;
        return;
      }
      if (!ghostMarker) {
        ghostElement = document.createElement('div');
        ghostElement.className = 'planner-ghost';
        ghostElement.setAttribute('aria-hidden', 'true');
        ghostElement.style.display = 'none';
        ghostMarker = new maplibre.Marker({
          element: ghostElement,
          // To the right of the cross-shaped cursor, which would hide it.
          anchor: 'left',
          offset: [16, 0],
        })
          .setLngLat([0, 0])
          .addTo(map);
      }
      const element = ghostElement;
      if (!element) return;
      element.innerHTML = '';
      const dot = document.createElement('span');
      dot.className = `planner-marker planner-marker--${spec.role} planner-ghost__dot`;
      // The "+" of a stop to add is a drawn icon: a text glyph is never quite centred.
      if (spec.label === '+') dot.append(iconElement('plus', 14));
      else dot.textContent = spec.label;
      const text = document.createElement('span');
      text.className = 'planner-ghost__text';
      text.textContent = spec.text;
      ghostText = text;
      element.append(dot, text);
    },
    setCursor(point: LngLat | null) {
      if (!point) {
        cursorMarker?.remove();
        cursorMarker = null;
        return;
      }
      if (!cursorMarker) {
        const element = document.createElement('div');
        element.className = 'planner-cursor';
        element.setAttribute('aria-hidden', 'true');
        cursorMarker = new maplibre.Marker({ element }).setLngLat(point);
        cursorMarker.addTo(map);
      } else {
        cursorMarker.setLngLat(point);
      }
      // The dot that follows the pointer along the route is left out where it would cover a marker
      // (the number of a stop, the letters of the start and the end).
      const at = map.project(point);
      const box = map.getContainer().getBoundingClientRect();
      const half = 7 + GHOST_CLEARANCE_PX;
      const hidden = [
        ...map
          .getCanvasContainer()
          .querySelectorAll<HTMLElement>(
            '.planner-marker:not(.planner-ghost__dot)',
          ),
      ].some((marker) => {
        const m = marker.getBoundingClientRect();
        return (
          m.right > box.left + at.x - half &&
          m.left < box.left + at.x + half &&
          m.bottom > box.top + at.y - half &&
          m.top < box.top + at.y + half
        );
      });
      cursorMarker.getElement().style.visibility = hidden ? 'hidden' : '';
    },
    setLocation(fix: LocationFix | null) {
      const first = !locationFix && !!fix;
      locationFix = fix;
      const circle = map.getSource(ACCURACY_SOURCE) as
        { setData(data: unknown): void } | undefined;
      circle?.setData(accuracyData(fix));
      if (!fix) {
        locationMarker?.remove();
        locationMarker = null;
        return;
      }
      if (!locationMarker) {
        const element = document.createElement('div');
        element.className = 'planner-location';
        element.setAttribute('aria-hidden', 'true');
        locationMarker = new maplibre.Marker({
          element,
          rotationAlignment: 'map',
          pitchAlignment: 'map',
        })
          .setLngLat(fix.position)
          .addTo(map);
      }
      locationMarker.setLngLat(fix.position);
      // A cone points where the user heads; it is hidden while the heading is unknown.
      locationMarker
        .getElement()
        .classList.toggle('planner-location--heading', fix.heading !== null);
      locationMarker.setRotation(fix.heading ?? 0);
      if (first) {
        map.easeTo({
          center: fix.position,
          zoom: Math.max(map.getZoom(), LOCATION_ZOOM),
          duration: 600,
        });
      }
    },
    destroy() {
      destroyed = true;
      locationMarker?.remove();
      locationMarker = null;
      clearMarkers();
      cursorMarker?.remove();
      cursorMarker = null;
      ghostMarker?.remove();
      ghostMarker = null;
      container.removeEventListener('mouseleave', hideGhost);
      map.off('mousemove', moveGhost);
      map.off('contextmenu', onContextMenu);
      map.off('mousedown', startRouteDrag);
      map.off('touchstart', startRouteDrag);
      endRouteDrag();
      map.off('mousemove', onMouseMove);
      map.off('styledata', onStyleData);
      map.off('zoomend', onZoomEnd);
      map.off('click', onClick);
      map.off('touchstart', noteTouch);
      for (const id of [
        SAVED_TRACE_LAYER,
        PREVIEW_LAYER,
        HIGHLIGHT_LAYER,
        SURFACE_LAYER,
        SELECTED_LAYER,
        SELECTED_CASING_LAYER,
        ALTERNATIVE_LAYER,
        ALTERNATIVE_CASING_LAYER,
        ACCURACY_LINE_LAYER,
        ACCURACY_FILL_LAYER,
      ]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      for (const id of [
        SOURCE,
        SURFACE_SOURCE,
        HIGHLIGHT_SOURCE,
        PREVIEW_SOURCE,
        SAVED_TRACE_SOURCE,
        ACCURACY_SOURCE,
      ]) {
        if (map.getSource(id)) map.removeSource(id);
      }
    },
  };
}
