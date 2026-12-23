// Round dots of ink that swell and run together near the stickers
uniform float cell;
uniform float gather;
uniform float turn;
uniform float ink;

vec3 look(vec2 p, float open) {
	mat2 r = turned(turn);
	vec2 q = r * p / cell, i = floor(q);
	float wet = 0.;
	for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
		vec2 middle = i + vec2(x, y) + .5;
		vec4 f = field((middle * cell) * r);
		float tone = max(f.b * gather, f.r * uShadow * 1.2) + .1 * away(p) * open;
		float radius = .74 * sqrt(clamp(tone, 0., 1.)) * smoothstep(.02, .09, tone);
		// Near dots join as drops of ink do.
		float d = max(length(q - middle), 1e-3);
		wet += pow(radius / d, 6.);
	}
	float side = pow(max(wet, 1e-6), -1. / 6.) - 1.;  // 0 on the edge of the ink
	float soft = .75 / (cell * uRatio * .5);
	return mix(uGround, uDark, (1. - smoothstep(-soft, soft, side)) * ink);
}
