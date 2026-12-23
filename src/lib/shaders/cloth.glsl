// A flag hanging in still air
uniform float fold;
uniform float width;
uniform float tilt;
uniform float weave;

/** As noise(), but worked out in full. A texture blends in small steps, and those show as ridges on a smooth fold. */
float smoother(vec2 p) {
	vec2 i = floor(p), f = p - i;
	f *= f * (3. - 2. * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}

float drape(vec2 p) {
	vec2 q = turned(tilt) * p / width;
	float t = uTime * .1;
	q.x += .55 * smoother(q * vec2(.8, .45) + vec2(t, 0.)) + .2 * smoother(q * vec2(1.7, .8) + vec2(5., t * 1.3));
	// Rounded crests with narrow troughs between them
	float a = 1. - 2. * pow(.5 - .5 * sin(q.x * 6.2832 + .4 * sin(q.y * 1.3 + t * 2.)), 2.2);
	float b = sin(q.x * 10.7 - q.y * .9 + t * 1.7);
	return a * .62 + b * .3 * smoother(q * .9 + 20. - t);
}

vec3 look(vec2 p, float open) {
	float h = drape(p);
	vec2 slope = vec2(dFdx(h), -dFdy(h)) * uRatio * width * .19;
	float facing = -dot(slope, uLight);
	float k = facing * .75 + (h - .1) * .2;
	k = (k > 0. ? k * .8 : k * 1.5) * fold * 1.5 * mix(.22, 1., open);
	vec2 thread = p * 2.0944 / 1.5;
	float cross2 = sin(thread.x * 1.5) * sin(thread.y * 1.5);
	k += cross2 * weave * .16;
	// A shadow bends over the folds.
	return shaded(lit(k), p + slope * 7. * fold);
}
