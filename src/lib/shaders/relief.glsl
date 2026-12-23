// The sheets in smooth light. Needs sheets.glsl.
vec3 look(vec2 p, float open) {
	float h = height(p, open);
	float level = floor(h), soft = fwidth(h);
	float shade = overhang(p, level, open);
	float t = level / max(steps - 1., 1.);
	float k = depth * mix(-.62, .3, t) * mix(.0, 1., open);
	// The cut edge of the sheet catches the light.
	float rim = (1. - smoothstep(0., 1.5, (h - level) / max(soft, 1e-4))) * step(1., level);
	vec2 up = vec2(dFdx(h), -dFdy(h));
	k += rim * .35 * max(0., dot(normalize(-up + 1e-5), uLight));
	vec3 c = mix(lit(k), deep() * .6, min(shade * uShadow * 1.2, .9));
	return shaded(c, p);
}
