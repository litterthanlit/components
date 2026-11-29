import { parts, type PartInfo } from "@/components/anatomy/parts";

/*
 * Studies that can be taken apart on their pages, and what each says about
 * its own parts where the general line in components/anatomy/parts.ts isn't
 * enough. A study is listed here once its parts carry `data-part`.
 */
export const anatomy: Record<string, Partial<Record<string, Partial<PartInfo>>>> = {
  "title-crawl": {
    bezel: { note: "Black, with a polished edge, round the player's own screen: dissolves on the Slab so the hairline regions sit straight on the glass." },
    screen: { note: "One ground parted by hairlines: a path and live text input along the top, the 3D stage on the left, a parameter list with the spring-gliding blue accent bar on the right, and tactile keycaps across the footer." },
    face: { name: "Stage", tokens: [], note: "Six live 3D perspective spaces: a real CSS preserve-3d gridded chamber (Box & seamless 3-Wall Wrap) plus a shared 60fps parametric wireframe + matrix3d tangent-frame engine for Orb, Spiral Helix tunnel, Curved Drum rotunda, and Wave terrain." },
    key: { note: "Five tactile keys in the footer (↑, ↓, ←, →, space) that step controls, adjust values, and toggle playback, sinking 2 px under a press." },
    light: { tokens: ["--device-meter-off", "--device-rec"], note: "Beside the readout in the footer: glowing red while motion runs, dim when paused." },
    glass: { note: "The screen's sheen and hairline edge, over the stage." },
  },
  spool: {
    screen: { tokens: ["--device-window"], note: "A roll of frames in raw WebGL2 over smoked glass. Spooling fast, the strip bends in an even arc, narrow through the middle and wide at the ends, as if round a drum." },
    glass: { note: "A sheen over the screen and its edge, where the light catches the glass." },
    key: { note: "A second place to hold the reel: the face stays down as long as the hand does." },
    light: { tokens: ["--device-meter-off", "--device-meter-on", "--device-rec"], note: "A speed meter on a log scale, as the motor ramps: one light as the reel starts, the last, red, at the redline." },
    lcd: { note: "The frame at the gate and its title, written by the loop that clicks as each frame passes, so the count runs with the sound." },
  },
  knob: {
    cap: { note: "Knurled round its skirt by a conic gradient from var(--a), so it turns without a transform." },
    light: { tokens: ["--device-meter-off", "--device-meter-on"], note: "Fifteen strokes round the collar, lit by the same spring that turns the cap and clicks the detents." },
    lcd: { note: "The spring writes the value straight into the glass, so it counts through the detents with the clicks." },
  },
  "hold-to-confirm": {
    light: { tokens: ["--device-meter-off", "--device-rec"], note: "Twelve lights, one click a little higher as each comes on, drawn from a frame loop so holding never re-renders." },
    cap: { tokens: ["--device-wheel-face", "--device-key-shadow"], note: "A cap with a key's shadows, so it sinks 2px while held. Its mark glows as the hold builds." },
  },
  switch: {
    key: { name: "Caps", note: "A knurled key on an over-centre spring: it lags the finger toward the centre, then snaps through onto the far stop." },
    well: { name: "Tracks", note: "Recessed into the plate; the orange stripe in each is uncovered as its cap slides on." },
    light: { tokens: ["--device-meter-off", "--device-hold"], note: "Orange when a switch is on, lit on the frame the cap snaps over, not when React hears about it." },
  },
  fader: {
    key: { name: "Caps", note: "A ridged key riding the slot. Values from outside travel on a motor; a hand's land at once, and the motor lets go." },
    lettering: { note: "The scale, engraved beside the slot, with 0 dB in the stronger grey: the unity detent catches the cap there." },
    light: { tokens: ["--device-meter-off", "--device-meter-on", "--device-hold"], note: "Each channel's automation: grey in Read, orange while a hand is on the cap in Touch." },
  },
  "one-time-code": {
    lcd: { name: "Cells", note: "Seven segments over the faint 8 of their unlit ones, drawn under one real input, so paste and autofill just work." },
    bezel: { note: "Black, with a polished edge, round the cells: a strip of glass set into the plate." },
    light: { tokens: ["--device-meter-off", "--device-hold", "--device-rec"], note: "Orange while the code is checked, red when it is wrong." },
  },
  "vu-meter": {
    face: { note: "Backlit paper behind the glass: a scale linear in voltage, 0 VU seven tenths of the way across, and a needle with VU ballistics." },
    glass: { tokens: [], note: "A sheen over each face, breaking at 36%, and the lamp's falloff toward the corners." },
    light: { tokens: ["--device-meter-off", "--device-rec"], note: "The peak lights hold 600 ms past +3 VU; Slate's lights while the 1 kHz tone plays." },
  },
  "number-ticker": {
    bezel: { note: "The tape counter's window: black, set into the well, with the separators printed on its frame between the drums." },
    light: { tokens: ["--device-lcd-ink", "--device-rec"], note: "Which way the count went: white for up, red for down." },
  },
  "tape-reels": {
    window: { note: "Smoked glass set deeper than an LCD, with a fine grille behind it and the lamp that lights the transport." },
    glass: { tokens: [], note: "The window's sheen, breaking hard at 44%." },
  },
  "step-sequencer": {
    key: { name: "Steps", note: "Sixty-four keys, each with a light in a window across its top: grey when set, red as the playhead fires it." },
    light: { tokens: ["--device-meter-off", "--device-meter-on", "--device-rec"], note: "Read from the same audio-clock queue as the notes, so they land with the sound." },
  },
  "agent-status": {
    lcd: { note: "The run's readout: the state's chip, a clock in minutes, seconds and frames that counts only while the run is live, and the step." },
    light: { tokens: ["--device-meter-off", "--device-meter-on", "--device-rec", "--device-hold"], note: "Each phase latches once the run has passed it; the one firing flickers with every chunk of tokens through a 90 ms detector." },
    well: { name: "Wells", note: "Pressed into the plate: the readout's, and the small recess each light sits in." },
  },
  ticker: {
    matrix: { note: "Any text, set in the page's own typeface, rasterized at the matrix's height and thresholded into dots; the canvas redraws only when a column changes." },
    glass: { note: "The strip's sheen, over the dots." },
    light: { tokens: ["--device-meter-off", "--device-rec", "--device-hold"], note: "The tone of the message showing, in a light beside its name." },
  },
  "agent-indicators": {
    lcd: { note: "Seven segments chasing round, meters taking tokens in, a matrix working through interference: each a face of the same glass." },
    window: { note: "Smoked glass for the tuner's needle and the reels that write to tape." },
    well: { name: "Wells", note: "Pressed into the plate: one for the indicator in use, one under each of the six, and a recess for every step light." },
  },
  visualizer: {
    bezel: { note: "Black, with a polished edge, round the display: glass set into the whole plate." },
    screen: { name: "Display", note: "A scope in raw WebGL feedback, playing a beat of its own, shown only through round dots lit or not against an ordered dither over ghosts at 8%; a hand backlights the dots under it." },
    glass: { note: "The display's sheen and edge, over the dots." },
  },
  "gradient-keys": {
    screen: { note: "Long exposures in traditional Japanese palettes: noise sweeping across as it flows along. The work, so it keeps its own colours in both themes." },
    glass: { note: "A sheen over each screen and its edge, where the light catches the glass." },
    light: { tokens: ["--device-meter-off", "--device-meter-on"], note: "On at once under the selection, off at exit speed." },
  },
  "command-menu": {
    bezel: { note: "Black, with a polished edge, round the player's own screen: the menu is a second screen, not a card." },
    screen: { name: "Screen", note: "The site's own ground under glass: its canvas and type, and the accent bar gliding on a spring between rows." },
    glass: { note: "The screen's sheen, and the backlight's bloom as it wakes." },
  },
  "file-browser": {
    bezel: { note: "Black, with a polished edge, round the player's own screen: a second screen, not a card." },
    screen: { name: "Screen", note: "The site's own ground under glass: the path, the files, and the accent bar gliding on a spring between rows." },
    face: { name: "Preview", tokens: [], note: "Quick Look for the selected take, with no fill of its own: clipped from its left edge so it slides in without leaving its box, the files drawing in to make room. Its previews stand in a column that rises on the bar's own spring." },
    light: { tokens: ["--device-meter-off", "--device-meter-on", "--device-rec"], note: "Beside the readout, as on the Slab's: red with its glow while a take plays, lit grey once one has loaded." },
    glass: { note: "The screen's sheen, and the backlight's bloom as it wakes." },
  },
  "copy-button": {
    lcd: { note: "A character LCD. Copied, the command leaves in a wave from right to left, each character scrambling through the half-width katakana in an HD44780's ROM; it decodes back in from the left." },
    lettering: { name: "Glyphs", tokens: ["--device-key-ink", "--device-engrave-glyph"], note: "The copy mark and the check share the key's face and cross-fade; the check draws itself in over 400 ms." },
  },
};

/** What the anatomy says about one of a study's parts. */
export function partInfo(slug: string, kind: string): PartInfo {
  const base = parts[kind] ?? { name: kind, tokens: [], note: "" };
  return { ...base, ...anatomy[slug]?.[kind] };
}
