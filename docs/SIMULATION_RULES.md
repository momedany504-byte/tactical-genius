# Simulation rules — Phase 6 implementation

Status: engine foundation in development; the simulator module remains Planned until setup, playback, persistence, comparison and browser verification are complete.

The engine is a deterministic geometric rehearsal of the supplied lineup snapshot. It does not predict a match or infer player ability. Every participant originates in a real assigned squad slot. Unfilled slots produce no simulated players; both sides require at least one participant. Teams retain the eleven-a-side, seven-a-side or futsal pitch dimensions and capacity.

Coordinates are physical metres. Home attacks left to right; away coordinates rotate 180 degrees from the editor's team-relative space. A bounded tick interval of 0.1–1 seconds and duration of 5–180 seconds produce at most 1,801 frames. Inputs are detached from editor state. The run records the engine version and scenario ID; no clock, network or unseeded random input enters execution.

Movement uses formation anchors, duty, mentality, width and defensive line, then controlled instruction tags. Width scales lateral spread; defensive line and mentality shift anchors in the attacking direction. Counter transition adds forward support; rest defence retains defending roles. Explicit movement/running drawings near a participant's anchor provide a route target. Hold-position cancels those route targets. Goalkeepers track the ball laterally within a small area, with sweeper/mark-post instructions supported. Free-text notes and freehand annotations are not interpreted.

Low/mid/high pressing uses a 5/10/18 metre engagement radius. A ball inside an applicable pressing polygon adds ten metres; aggressive/delayed pressing adjusts it by +5/−3 metres. Entering engagement emits a press event. Position changes obey a shared explicit speed assumption, with at most 15% speed reduction during a three-minute rehearsal; these are model parameters, not measured player statistics.

The initial possession side's nearest assigned player collects the ball from the supplied start. A carrier chooses passes by receiver openness, progress, distance and build-up style, with nearby passing drawings adding preference. A seeded small tie-break term makes the same snapshot/seed reproducible. The receiver waits at the chosen target while the ball travels at the configured physical speed. Defenders intercept by actual proximity; tackles use the same bounded radius with a two-second cooldown after a turnover. Completion and turnover events follow these rules rather than sampled success probabilities. Shots, goals, referee decisions and an offside rule are not implemented.

Results sum possession time, event counts and actual movement distances. Zone entries and final-third crossings derive from ball positions. Comparison subtracts alternative minus baseline and requires equal durations for raw totals. These totals describe the simulation only. Playback and result UI must carry that label and show these assumptions.

Current limits: uniform speed parameters, simplified pressing/tackling and transition responses, no physical player collisions, no match clock/scoring, no inference from photographs or free-form coaching notes. Dense formations may overlap. These limits must remain visible when the simulator becomes live.
