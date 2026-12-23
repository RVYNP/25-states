#version 300 es
// Where the stickers are: r is their shadow, g the line where they touch the ground, b how near one is.
precision highp float;
uniform sampler2D uShapes;
uniform vec2 uGrid;
uniform float uReach;
in vec2 vAt;
flat in vec4 vPose;   // cos, sin, scale, half the width of the shape's cell in the sticker's units
flat in vec4 vShade;  // offset of the shadow, how much larger it is, how soft
flat in vec3 vMore;   // height 0 to 1, how solid the sticker is, cell
out vec4 o;

/** Distance to the sticker's edge in pixels, for a point relative to its centre. Negative inside. */
float edge(vec2 q) {
	vec2 at = vec2(q.x * vPose.x + q.y * vPose.y, q.y * vPose.x - q.x * vPose.y) / (vPose.z * vPose.w);
	vec2 near = clamp(at, -.98, .98);
	vec2 cell = vec2(mod(vMore.z, uGrid.x), floor(vMore.z / uGrid.x));
	float d = texture(uShapes, (cell + near * .5 + .5) / uGrid).r;
	return (d + length(at - near) * vPose.w) * vPose.z;
}

void main() {
	float shadow = edge((vAt - vShade.xy) / vShade.z) * vShade.z;
	float here = max(edge(vAt), 0.);
	o = vec4(
		(1. - smoothstep(-vShade.w, vShade.w, shadow)) * mix(1., .8, vMore.x),
		exp(-here / 3.5) * (1. - vMore.x),
		exp(-here / uReach) * (1. - .7 * vMore.x),
		0.
	) * vMore.y;
}
