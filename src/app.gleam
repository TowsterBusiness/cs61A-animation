//// Animator -- an application for program-generated drawings.

import builtins
import data
import drawing
import editor
import errors
import examples
import gleam/int
import gleam/list
import gleam/result
import gleam/string
import lustre
import lustre/attribute as attr
import lustre/effect.{type Effect}
import lustre/element.{type Element}
import lustre/element/html
import lustre/event
import parser
import render
import shape.{type Path}

/// Your app's public address, once you've deployed it in Problem 13, such as
/// "https://your-username.github.io/animator/".
pub const public_url = ""

/// Set to True if you would like your app's URL included in the course gallery.
pub const include_app_in_gallery = False

/// A link to your video from Problem 14, which anyone with the link can watch.
pub const video_url = ""

/// Set to True if you would like your video included in the course gallery.
pub const include_video_in_gallery = False

const default_code =
  "fn draw(shape_slider: Int) -> List(Path) {\n  [Path(Line(Point(0, 0), Point(100, 100)), 0, 10, 2)]\n}\n"

// ── Model ──────────────────────────────────────────────────────────────────────

pub type Model {
  Model(
    source: String,
    code_open: Bool,
    output: String,
    library: List(#(String, String)),
    selected: String,
    shape_slider: Int,
    speed: Int,
    follow: Int,
    drop_ready: Bool,
    falling: Bool,
  )
}

pub type Msg {
  SetCode(String)
  ToggleCode
  SetShape(Int)
  SetSpeed(Int)
  SetFollow(Int)
  SelectDrawing(String)
  NewDrawing(String)
  MouseMove(Int, Int)
  DropReady(Bool)
  Drop
}

pub fn init(_flags: Nil) -> #(Model, Effect(Msg)) {
  let #(library, selected) = data.load_library(examples.all)
  let source = result.unwrap(list.key_find(library, selected), default_code)
  #(
    Model(
      source: source,
      code_open: True,
      output: "",
      library: library,
      selected: selected,
      shape_slider: 10,
      speed: 10,
      follow: 0,
      drop_ready: False,
      falling: False,
    ),
    effect.batch([
      editor.mount(source, SetCode),
      effect.from(fn(dispatch) { dispatch(SetCode(source)) }),
      render.watch_mouse(MouseMove),
      render.watch_ready(DropReady),
    ]),
  )
}

fn run_source(shape_slider: Int, source: String) -> Result(List(Path), String) {
  case parser.parse_program(source, builtins.global_frame()) {
    Error(msg) -> Error(msg)
    Ok(program) ->
      drawing.try_draw(shape_slider, program)
      |> result.map_error(errors.error_message)
  }
}

fn draw(shape_slider: Int, source: String) -> #(String, Effect(Msg)) {
  case run_source(shape_slider, source) {
    Ok(paths) -> #(
      "",
      effect.from(fn(_) {
        render.set_drawing(
          list.map(paths, fn(path) { render.render_path(path, "#ffffff") }),
        )
      }),
    )
    Error(msg) -> #(msg, effect.from(fn(_) { render.set_drawing([]) }))
  }
}

fn save(library: List(#(String, String)), selected: String) -> Effect(Msg) {
  effect.from(fn(_) { data.save_library(library, selected) })
}

fn open(model: Model, library: List(#(String, String)), name: String) {
  let source = result.unwrap(list.key_find(library, name), default_code)
  let #(output, drawing_effect) = draw(model.shape_slider, source)
  #(
    Model(
      ..model,
      library: library,
      selected: name,
      source: source,
      output: output,
    ),
    effect.batch([
      editor.mount(source, SetCode),
      effect.from(fn(_) { render.reset_clock() }),
      drawing_effect,
      save(library, name),
    ]),
  )
}

pub fn update(model: Model, msg: Msg) -> #(Model, Effect(Msg)) {
  case msg {
    ToggleCode -> #(Model(..model, code_open: !model.code_open), effect.none())

    SetCode(text) -> {
      let library =
        list.map(model.library, fn(entry) {
          case entry.0 == model.selected {
            True -> #(entry.0, text)
            False -> entry
          }
        })
      let #(output, drawing_effect) = draw(model.shape_slider, text)
      #(
        Model(..model, source: text, library: library, output: output),
        effect.batch([save(library, model.selected), drawing_effect]),
      )
    }

    SetShape(value) -> {
      let #(output, drawing_effect) = draw(value, model.source)
      #(Model(..model, shape_slider: value, output: output), drawing_effect)
    }

    SetSpeed(value) -> #(
      Model(..model, speed: value),
      effect.from(fn(_) { render.set_speed(int.to_float(value) /. 10.0) }),
    )

    // 0 plants the tree in the center. 1 plants it on the mouse and, for a
    // reset-on-move drawing, starts the growth over.
    SetFollow(value) -> {
      render.set_follow(value)
      let #(output, drawing_effect) = draw(model.shape_slider, model.source)
      #(
        Model(..model, follow: value, output: output),
        effect.batch([
          effect.from(fn(_) { render.reset_clock() }),
          drawing_effect,
        ]),
      )
    }

    SelectDrawing("") -> #(
      model,
      effect.from(fn(dispatch) {
        dispatch(NewDrawing(data.prompt_drawing_name()))
      }),
    )

    SelectDrawing(name) -> open(model, model.library, name)

    NewDrawing("") -> #(model, effect.none())

    NewDrawing(name) ->
      case list.key_find(model.library, name) {
        Ok(_) -> open(model, model.library, name)
        Error(_) ->
          open(model, list.append(model.library, [#(name, default_code)]), name)
      }

    // mx and my change with the pointer. Re-run the drawing. A source that
    // contains "reset-on-move" starts its animation over; other drawings keep
    // the clock, so a follower stays put under the cursor. A dropped drawing
    // is being dragged, so the pointer no longer rebuilds it.
    MouseMove(_, _) ->
      case model.falling {
        True -> #(model, effect.none())
        False -> {
          let #(output, drawing_effect) = draw(model.shape_slider, model.source)
          let plant_on_mouse =
            model.follow > 0 && string.contains(model.source, "reset-on-move")
          let effects = case plant_on_mouse {
            True -> [effect.from(fn(_) { render.reset_clock() }), drawing_effect]
            False -> [drawing_effect]
          }
          #(Model(..model, output: output), effect.batch(effects))
        }
      }

    DropReady(ready) -> #(
      Model(..model, drop_ready: ready, falling: False),
      effect.none(),
    )

    Drop -> #(
      Model(..model, falling: True, drop_ready: False),
      effect.from(fn(_) { render.drop_bodies() }),
    )
  }
}

pub fn view(model: Model) -> Element(Msg) {
  let app_class = case model.code_open {
    True -> "app"
    False -> "app code-hidden"
  }
  html.div([attr.class(app_class)], [
    html.div([attr.class("code-col")], [editor.view_panel(ToggleCode)]),
    view_anim(model),
  ])
}

fn view_anim(model: Model) -> Element(Msg) {
  html.div([attr.class("canvas-area")], [
    view_reveal_code(model),
    html.canvas([attr.id("animation-canvas"), attr.class("canvas")]),
    view_error(model),
    view_drop(model),
    view_controls(model),
  ])
}

fn view_drop(model: Model) -> Element(Msg) {
  case model.drop_ready && !model.falling {
    True ->
      html.button(
        [
          attr.class("drop-btn"),
          attr.attribute("title", "Drop the drawing"),
          event.on_click(Drop),
        ],
        [html.text("Drop")],
      )
    False -> element.none()
  }
}

fn view_error(model: Model) -> Element(Msg) {
  case model.output {
    "" -> element.none()
    msg -> html.pre([attr.class("output")], [html.text(msg)])
  }
}

fn view_controls(model: Model) -> Element(Msg) {
  let options =
    list.map(model.library, fn(entry) {
      html.option(
        [attr.value(entry.0), attr.selected(entry.0 == model.selected)],
        entry.0,
      )
    })
  html.div(
    [attr.class("controls")],
    list.flatten([
      [
        html.select(
          [
            attr.attribute("data-test-id", "drawing-select"),
            event.on_input(SelectDrawing),
          ],
          list.append(options, [html.option([attr.value("")], "+ New drawing")]),
        ),
        html.input([
          attr.type_("range"),
          attr.min("0"),
          attr.max("100"),
          attr.value(int.to_string(model.shape_slider)),
          attr.attribute("data-test-id", "shape-slider"),
          event.on_input(fn(text) { SetShape(result.unwrap(int.parse(text), 0)) }),
        ]),
      ],
      follow_control(model),
      [
        html.input([
          attr.type_("range"),
          attr.min("-30"),
          attr.max("30"),
          attr.value(int.to_string(model.speed)),
          attr.attribute("data-test-id", "speed-slider"),
          event.on_input(fn(text) { SetSpeed(result.unwrap(int.parse(text), 10)) }),
        ]),
      ],
    ]),
  )
}

// Shown for a drawing that reads `follow`. Left keeps the tree centered.
fn follow_control(model: Model) -> List(Element(Msg)) {
  case string.contains(model.source, "follow > 0") {
    False -> []
    True -> [
      html.span([attr.class("slider-label")], [html.text("Place")]),
      html.input([
        attr.type_("range"),
        attr.min("0"),
        attr.max("1"),
        attr.attribute("step", "1"),
        attr.value(int.to_string(model.follow)),
        attr.attribute("title", "0 keeps the tree in the center. 1 plants it on the mouse."),
        attr.attribute("data-test-id", "follow-slider"),
        event.on_input(fn(text) { SetFollow(result.unwrap(int.parse(text), 0)) }),
      ]),
    ]
  }
}

fn view_reveal_code(model: Model) -> Element(Msg) {
  case model.code_open {
    True -> element.none()
    False ->
      html.button(
        [
          attr.class("icon-btn reveal-code"),
          attr.attribute("title", "Show code"),
          event.on_click(ToggleCode),
        ],
        [html.text("⟩")],
      )
  }
}

pub fn main() -> Nil {
  let app = lustre.application(init, update, view)
  let assert Ok(_) = lustre.start(app, "#app", Nil)
  Nil
}
