// One ink in the pattern of the portraits. Needs bayer.glsl.
uniform float falloff;
uniform float ink;

vec3 look(vec2 p, float open) {
	float cell = dot8();
	vec2 at = floor(p * uRatio / cell);
	vec2 middle = (at + .5) * cell / uRatio;
	vec4 f = field(middle);
	float tone = falloff * smoothstep(.25, 1.25, away(middle)) * open;
	tone = 1. - (1. - tone) * (1. - f.r * uShadow * 1.1);
	return mix(uGround, uDark, step(bayer(ivec2(at) & 7), tone) * ink);
}
