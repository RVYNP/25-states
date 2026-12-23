// One lamp over the middle of a deep hollow. Shadows point away from it.
uniform float depth;
uniform float radius;
uniform float bands;

vec3 look(vec2 p, float open) {
	float d = length(p - uLamp.xy) / (radius * .72 * uLamp.z);
	float fall = 1. / (1. + d * d * 2.6);
	if (bands > 0.) {
		float b = fall * bands, w = fwidth(b);
		fall = (floor(b) + smoothstep(1. - w * 1.5, 1., fract(b))) / bands;
	}
	float k = depth * mix(.0, (fall - .66) * 2.4, open);
	return shaded(lit(k > 0. ? k * .9 : k), p);
}
