// Sheets of cut paper stacked up to each sticker, like the contours on a map
uniform float steps;
uniform float land;
uniform float drop;
uniform float depth;

float height(vec2 p, float open) {
	float hills = noise(p / 210.) * .7 + noise(p / 95. + 30.) * .3;
	float near = field(p).b;
	return (1. - (1. - near) * (1. - land * hills * hills * 1.5)) * steps * open;
}

/** The shadow that higher sheets cast on this one */
float overhang(vec2 p, float level, float open) {
	float shade = 0.;
	for (int i = 1; i <= 8; i++) {
		float far = float(i) / 8.;
		vec2 at = p + uLight * drop * far;
		shade += smoothstep(0., .12, height(at, open) - level - 1.) * (1.2 - far * .6);
	}
	return shade / 4.5;
}
