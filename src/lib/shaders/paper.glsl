// A heavy sheet under a low lamp. The stickers press into it.
uniform float fibre;
uniform float falloff;
uniform float press;

float tooth(vec2 p, vec2 bend) {
	vec2 w = p + bend;
	float strands = noise(turned(28.) * w * vec2(.05, .8)) + noise(turned(-51.) * w * vec2(.06, .9) + 70.);
	return noise(p * .75) * .7 + strands * .75 + noise(p * .17) * .8;
}

vec3 look(vec2 p, float open) {
	vec2 bend = 9. * vec2(noise(p * .031), noise(p * .027 + 40.));
	float slope = tooth(p, bend) - tooth(p + uLight * 1.1, bend);
	float k = falloff * mix(.12, .45 - 1.25 * away(p), open);
	k += slope * fibre * mix(.22, .6, open);
	// The sheet dips at a sticker's edge: dark on the side by the light, bright on the other.
	k += (field(p - uLight * 5.).b - field(p + uLight * 5.).b) * press * 1.1;
	return shaded(lit(k), p);
}
