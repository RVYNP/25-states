// The 8 by 8 pattern of the portraits
uniform float mark;

/** The size of a dot in canvas pixels, always whole */
float dot8() {
	return max(1., floor(mark * uRatio + .5));
}

float bayer(ivec2 p) {
	int v = 0;
	for (int i = 0; i < 3; i++) {
		int x = (p.x >> i) & 1, y = (p.y >> i) & 1;
		v |= ((x ^ y) << 1 | y) << (2 * (2 - i));
	}
	return (float(v) + .5) / 64.;
}
