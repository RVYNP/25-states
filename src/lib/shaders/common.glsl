#version 300 es
// Shared by every look. Positions are CSS pixels from the page's top left. Colours are linear.
precision highp float;
uniform vec2 uPage;
uniform float uRatio;    // canvas pixels per CSS pixel
uniform float uFoot;     // the canvas's bottom edge, in its pixels from the page's top
uniform vec4 uTable;     // left, top, right, bottom of the part with no text on it
uniform vec2 uFeather;
uniform vec4 uHeads[2];  // headings on the table
uniform vec3 uGround;
uniform vec3 uDark;
uniform vec2 uBounds;    // how dark and how bright the ground may be under text
uniform vec2 uLight;     // toward the light
uniform vec3 uLamp;       // where it hangs, and the size of what it lights
uniform float uTime;
uniform float uShadow;
uniform float uGrain;
uniform sampler2D uField;
uniform sampler2D uNoise;
out vec4 o;

float hash(vec2 p) {
	vec3 q = fract(p.xyx * .1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

/** Soft noise from 0 to 1 with a new value at every whole step, 256 steps to a repeat */
float noise(vec2 p) {
	vec2 i = floor(p), f = p - i;
	return texture(uNoise, (i + f * f * (3. - 2. * f) + .5) / 256.).r;
}

mat2 turned(float degrees) {
	float a = radians(degrees);
	return mat2(cos(a), sin(a), -sin(a), cos(a));
}

float bright(vec3 c) {
	return dot(c, vec3(.2126, .7152, .0722));
}

vec4 field(vec2 p) {
	return texture(uField, vec2(p.x, uPage.y - p.y) / uPage);
}

/** The ground in shade: its own colour going deep, with some of the scheme's dark in it */
vec3 deep() {
	return mix(uGround * .16, uDark, .4);
}

/** The ground lighter by k above 0, or darker below it */
vec3 lit(float k) {
	return k > 0. ? uGround * (1. + k) + k * .035 : mix(uGround, deep(), min(-k, 1.));
}

vec3 shaded(vec3 c, vec2 p) {
	vec4 f = field(p);
	return mix(c, deep() * .6, min(1., max(f.r, f.g * .8) * uShadow));
}

/** 0 at the lit corner of the table, 1 across it. On a long page the light belongs to the table. */
float away(vec2 p) {
	vec2 from = max(uTable.xy, vec2(0)), to = min(uTable.zw, uPage), size = to - from;
	vec2 at = (p - (from + to) * .5) / size;
	return clamp(length(at - uLight * .62) / 1.25, 0., 1.);
}

/** `open` is 0 where there is text and 1 on the free part of the table. */
vec3 look(vec2 p, float open);

/** Bring a colour back toward the flat ground until text on it reads. */
vec3 readable(vec3 c) {
	float l = bright(c), g = bright(uGround);
	float t = l < uBounds.x ? (uBounds.x - l) / (g - l) : l > uBounds.y ? (l - uBounds.y) / (l - g) : 0.;
	return mix(c, uGround, clamp(t, 0., 1.));
}

void main() {
	vec2 pixel = vec2(gl_FragCoord.x, uFoot - gl_FragCoord.y);
	vec2 p = pixel / uRatio;
	vec2 in2 = min(p - uTable.xy, uTable.zw - p) / uFeather;
	float open = clamp(min(in2.x, in2.y), 0., 1.);
	for (int i = 0; i < 2; i++) {
		vec2 out2 = max(uHeads[i].xy - p, p - uHeads[i].zw);
		open = min(open, clamp(length(max(out2, 0.)) / 80., 0., 1.));
	}
	open = open * open * (3. - 2. * open);

	vec3 c = look(p, open);
	float speck = hash(floor(pixel) + 17.) - .5;
	c *= 1. + speck * uGrain * .35 * mix(.5, 1., open);
	c = mix(readable(c), c, smoothstep(0., .3, open));
	c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
	o = vec4(c + (hash(floor(pixel) + 91.) - .5) / 255., 1.);
}
