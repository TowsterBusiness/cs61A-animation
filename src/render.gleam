//// Convert each shape into a list of points called a RenderPath.

import lustre/effect.{type Effect}
import shape.{type Path, type Point, Line}

/// One path as canvas.mjs setDrawing consumes it (field by field): the
/// polyline, stroke colour/width, and the start and end times (in tenths of a second)
/// between which the reveal runs — so the renderer's clock needs no shape
/// knowledge.
pub type RenderPath {
  RenderPath(
    points: List(Point),
    thickness: Float,
    color: String,
    start: Float,
    end: Float,
  )
}

// ── The canvas (canvas.mjs) ───────────────────────────────────────────────────

/// Replace the drawing being animated in the page's
/// `<canvas id="animation-canvas">` element. If that element doesn't appear within
/// about 10 seconds, this logs an error to the browser console. This keeps the
/// current time, so a drawing that replaces a finished one appears complete. To
/// animate it from the start, also call reset_clock.
@external(javascript, "./canvas.mjs", "setDrawing")
pub fn set_drawing(paths: List(RenderPath)) -> Nil

/// Set the animation's speed, as a multiple of its normal speed: 1.0 is normal and
/// is where it starts, 0.0 pauses, and a negative rate plays it backward.
/// Time stops at the start of the drawing and when its last path finishes, so
/// playing a finished drawing again takes a call to reset_clock.
@external(javascript, "./canvas.mjs", "setSpeed")
pub fn set_speed(rate: Float) -> Nil

/// Jump the animation back to its start, where the canvas is empty.
@external(javascript, "./canvas.mjs", "resetClock")
pub fn reset_clock() -> Nil

/// Set the place slider. 0 keeps a `follow` drawing centered; 1 uses the mouse.
@external(javascript, "./canvas.mjs", "setFollow")
pub fn set_follow(value: Int) -> Nil

@external(javascript, "./canvas.mjs", "watchMouse")
fn do_watch_mouse(callback: fn(Int, Int) -> Nil) -> Nil

/// Report the mouse position, in canvas world coordinates, at most once per
/// frame while the pointer moves over the canvas.
pub fn watch_mouse(on_move: fn(Int, Int) -> msg) -> Effect(msg) {
  effect.from(fn(dispatch) {
    do_watch_mouse(fn(x, y) { dispatch(on_move(x, y)) })
  })
}

@external(javascript, "./canvas.mjs", "watchReady")
fn do_watch_ready(callback: fn(Bool) -> Nil) -> Nil

/// Report whether the reveal has finished, so the app can offer to drop it.
pub fn watch_ready(on_ready: fn(Bool) -> msg) -> Effect(msg) {
  effect.from(fn(dispatch) {
    do_watch_ready(fn(ready) { dispatch(on_ready(ready)) })
  })
}

/// Let the finished drawing fall. Only the bottom of each path hits the ground.
@external(javascript, "./canvas.mjs", "dropBodies")
pub fn drop_bodies() -> Nil

pub fn render_path(path: Path, color: String) -> RenderPath {
  case path.shape {
    Line(a, b) ->
      RenderPath([a, b], path.thickness, color, path.start, path.end)
  }
}
