//# sourceMappingURL=render.mjs.map
import * as $effect from "../lustre/lustre/effect.mjs";
import {
  setDrawing as set_drawing,
  setSpeed as set_speed,
  resetClock as reset_clock,
  setFollow as set_follow,
  watchMouse as do_watch_mouse,
  watchReady as do_watch_ready,
  dropBodies as drop_bodies,
} from "./canvas.mjs";
import {
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
  CustomType as $CustomType,
} from "./gleam.mjs";
import * as $shape from "./shape.mjs";
import { Line } from "./shape.mjs";

export { drop_bodies, reset_clock, set_drawing, set_follow, set_speed };

export class RenderPath extends $CustomType {
  constructor(points, thickness, color, start, end) {
    super();
    this.points = points;
    this.thickness = thickness;
    this.color = color;
    this.start = start;
    this.end = end;
  }
}
export const RenderPath$RenderPath = (points, thickness, color, start, end) =>
  new RenderPath(points, thickness, color, start, end);
export const RenderPath$isRenderPath = (value) => value instanceof RenderPath;
export const RenderPath$RenderPath$points = (value) => value.points;
export const RenderPath$RenderPath$0 = (value) => value.points;
export const RenderPath$RenderPath$thickness = (value) => value.thickness;
export const RenderPath$RenderPath$1 = (value) => value.thickness;
export const RenderPath$RenderPath$color = (value) => value.color;
export const RenderPath$RenderPath$2 = (value) => value.color;
export const RenderPath$RenderPath$start = (value) => value.start;
export const RenderPath$RenderPath$3 = (value) => value.start;
export const RenderPath$RenderPath$end = (value) => value.end;
export const RenderPath$RenderPath$4 = (value) => value.end;

/**
 * Report the mouse position, in canvas world coordinates, at most once per
 * frame while the pointer moves over the canvas.
 */
export function watch_mouse(on_move) {
  return $effect.from(
    (dispatch) => {
      return do_watch_mouse((x, y) => { return dispatch(on_move(x, y)); });
    },
  );
}

/**
 * Report whether the reveal has finished, so the app can offer to drop it.
 */
export function watch_ready(on_ready) {
  return $effect.from(
    (dispatch) => {
      return do_watch_ready((ready) => { return dispatch(on_ready(ready)); });
    },
  );
}

export function render_path(path, color) {
  let $ = path.shape;
  let a = $.start;
  let b = $.end;
  return new RenderPath(
    listPrepend(a, listPrepend(b, $List$Empty$const)),
    path.thickness,
    color,
    path.start,
    path.end,
  );
}
