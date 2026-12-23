// The sheets printed in one ink, in the pattern of the portraits. Needs sheets.glsl and bayer.glsl.
uniform float tint;
uniform float edge;

vec3 look(vec2 p, float open) {
	float cell = dot8();
	vec2 at = floor(p * uRatio / cell);
	vec2 middle = (at + .5) * cell / uRatio;
	float level = floor(height(middle, open));
	vec4 f = field(middle);
	// Lower sheets are darker, and each carries the shadow of the one above and of the stickers.
	float low = depth * .5 * (1. - level / max(steps - 1., 1.)) * open;
	// Never solid, so the deepest shadow still shows its dots.
	float shade = min(overhang(middle, level, open) * uShadow * 1.4, .8);
	float over = min(max(f.r, f.g * .8) * uShadow * 1.2, 1.);
	float tone = 1. - (1. - low) * (1. - shade) * (1. - over);
	vec3 ink = mix(deep() * .6, uDark, tint);
	vec3 c = mix(uGround, ink, step(bayer(ivec2(at) & 7), tone));
	// The cut edge toward the light is one row of bright dots.
	float before = floor(height(middle + uLight * cell / uRatio, open));
	return mix(c, lit(.55), step(before + .5, level) * edge * (1. - over));
}
