#version 300 es
precision highp float;
uniform vec2 uPage;
layout(location = 0) in vec4 aPlace;  // centre, half the size of the quad, unused
layout(location = 1) in vec4 aPose;
layout(location = 2) in vec4 aShade;
layout(location = 3) in vec3 aMore;
out vec2 vAt;
flat out vec4 vPose;
flat out vec4 vShade;
flat out vec3 vMore;

void main() {
	vAt = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * aPlace.z;
	vPose = aPose;
	vShade = aShade;
	vMore = aMore;
	vec2 at = (aPlace.xy + vAt) / uPage * 2. - 1.;
	gl_Position = vec4(at.x, -at.y, 0., 1.);
}
