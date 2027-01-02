// Label.boundingRect() observations on Ultra 4850X, Roku OS 16.0.4, FHD.
// Measure each glyph at 20 sizes. An advance
// is rounded down to a whole display pixel, including its adjustment for
// the following glyph. The units below are 1/10000 em. See the typography
// conformance notes for how to repeat those measurements.

// Printable ASCII in code point order, beginning with the space.
// prettier-ignore
const advances = [
  [
    2616, 3118, 3367, 6826, 5963, 7868, 6458, 1882, 3367, 3367, 4570, 5050, 1925, 4183, 2317, 5112,
    6683, 5176, 5963, 5817, 5646, 5612, 6139, 5541, 5963, 6139, 2317, 1925, 5050, 5050, 5050, 5286,
    9384, 6567, 6528, 6757, 6957, 5963, 5784, 7273, 7472, 2764, 4824, 6476, 5541, 8727, 7426, 7566,
    6211, 7566, 6308, 5963, 5858, 7183, 6458, 9061, 6308, 6211, 5541, 3317, 5112, 3317, 4523, 5050,
    2019, 5431, 6026, 5132, 6026, 5683, 3861, 6026, 5905, 2472, 2472, 5132, 2472, 9217, 5905, 5858,
    6026, 6026, 3974, 4869, 4428, 5817, 5352, 7714, 5159, 5352, 5112, 3564, 2616, 3564, 5050,
  ],
  [
    2574, 3275, 3920, 6922, 6184, 7952, 6725, 2183, 3624, 3624, 4523, 5050, 2361, 4354, 2472, 5513,
    6683, 5477, 6080, 5768, 5963, 5715, 6184, 5646, 6080, 6184, 2472, 2361, 5050, 5050, 5050, 5385,
    9428, 6826, 6633, 6894, 7048, 6106, 5963, 7528, 7528, 2981, 5050, 6863, 5572, 8727, 7528, 7683,
    6236, 7683, 6589, 6184, 6139, 7223, 6683, 9317, 6528, 6349, 5795, 3606, 5513, 3606, 4354, 5050,
    2317, 5477, 6026, 5211, 6026, 5817, 4095, 6026, 6026, 2683, 2683, 5513, 2683, 9236, 6026, 5918,
    6026, 6026, 4142, 4950, 4570, 5963, 5513, 7952, 5385, 5513, 5231, 3727, 2764, 3727, 5050,
  ],
];

// [regular adjustment, bold adjustment, pairs]. Each group shares the
// same observed rounding interval at 33, 36, 45 and 100 display pixels.
// prettier-ignore
const adjustments: [number, number, string][] = [
  [-1101, -1139, 'F, F.'],
  [-1018, -822, 'oT pT'],
  [-1003, -1002, 'FJ L? P, P. PJ aT'],
  [-996, -850, 'Tc Td Te Tg To Tq bT eT'],
  [-908, -910, 'VA pY'],
  [-897, -884, 'AV AY LV YA Yc Yd Ye Yg Yo Yq bY eY oY'],
  [-799, -709, 'hT mT nT'],
  [-799, -808, '\'J 7A AT L\' LT TA a?'],
  [-709, -688, 'LY VJ Ya o? p?'],
  [-688, -699, 'A? Ta b? e? h? m? n?'],
  [-671, -561, 'Tm Tn Tp Tr e)'],
  [-594, -467, '7d 7e 7g 7o 7q gT qT uT'],
  [-586, -588, ',T .T 74 7s PA Vc Vd Ve Vg Vo Vq YJ Ym Yn Yp Yr b) mY o) tt vA yA'],
  [-578, -610, '(c (d (e (g (o (q A7 Av Ay T, T. T4 TJ Ts WJ Ys hY nY p)'],
  [-545, -457, '\'c \'d \'e \'g \'o \'q 7c Kv Ky s7'],
  [-501, -511, ',t ,v ,y -T .t .v .y 7, 7. FA Fc Fd Fe Fg Fo Fq L- L7 Lt T- Tz Va a7 b7 e7 h7 hV m7'],
  [-501, -511, 'mV n7 nV o7 p7 v, v. y, y.'],
  [-471, -337, 'Tv Ty UJ'],
  [-412, -321, '7C 7G 7O 7Q WA at'],
  [-410, -417, '\'A Fs Fu G7 KC LG LO LQ LU LW Lu eV oV'],
  [-396, -379, '1t DT K- K0 K6 KG KO KQ LC OT QT TC TG TO TQ'],
  [-396, -398, '17 1? 1C 1G 1O 1Q 7- 75 7a A\' AW Aw DY JJ OY QY Tu Y4 YC YG YO YQ Yu bV f- fc fd fe'],
  [-396, -398, 'fg fo fq g7 g? h\' kc kd ke kg ko kq m\' n\' pV q7 q? u7 u?'],
  [-314, -313, ',) ,0 ,6 ,C ,G ,O ,Q ,U ,Y 7m 7n 7p 7r 9, 9. 97 D) D, D. D7 J, J. Z- bt et gV ot pt'],
  [-314, -313, 'qV s) s? v7'],
  [-298, -300, '(, (. (a (s -Y .) .0 .6 .C .G .O .Q .U .Y 0, 0. 07 1Y Kc Kd Ke Kg Ko Kq P3 PZ RU V4'],
  [-298, -300, 'Vs XC XG XO XQ a\' a) f. k- kC kG kO kQ mt mv my oW tY y7'],
  [-295, -362, '(C (G (O (Q Fa Wc Wd We Wg Wo Wq ft ku xc xd xe xg xo xq'],
  [-292, -311, 'DX L0 L6 O) O, O. O7 OX Q) Q, Q. Q7 QX Tt U, U. f, ht nt r, r. uV'],
  [-288, -172, 'Tw rc rd re rg ro rq'],
  [-253, -227, '2Y 2d 2e 2g 2o 2q D? DA DV DZ GT T0 T6 Wa pW tu'],
  [-230, -252, '-A -V -X 9T 9X 9Y O? OA OV OZ Q? QA QV QZ Y, Y- Y. YS bW eW hv hy nv ny'],
  [-206, -209, '(m (n (p (r (u 0X 0Y 2c 70 76 A- AC AG AO AQ At B7 BV FC FG FO FQ FS Fm Fn Fp Fr P4'],
  [-206, -209, 'P7 Pc Pd Pe Pg Po Pq V, V- V. VC VG VO VQ VS Vm Vn Vp Vr Vu ZC ZG ZO ZQ Zc Zd Ze Zg'],
  [-206, -209, 'Zo Zq e, e. eX ef ev ex ey kV w, w. w7 wA'],
  [-200, -192, '0T 7u K? KU Ku Kw W, W. W4 d? k3 k8 k? p, p. pX pf pv px py'],
  [-196, -197, '\'C \'G \'O \'Q \'S \'s .V .W .c .d .e .g .o .q .w 13 1v 1y R7 av ay f4 h) n) r7 vc vd ve'],
  [-196, -197, 'vg vo vq yc yd ye yg yo yq'],
  [-160, -167, ',V ,W ,c ,d ,e ,g ,o ,q ,w 2C 2G 2O 2Q 78 Lc Ld Le Lg Lo Lq Xc Y0 Y6 c7 ff k0 k6 o,'],
  [-160, -167, 'o. oX of ov ox oy tc td te tg to tq'],
  [-130, -94, 'DS Dx S7 S? SY Sv Sw Sy au oA ow'],
  [-127, -209, 'B? X- X0 X6 Xd Xe Xg Xo Xq Xt b, b. bX bf bv bx by m) zc zd ze zg zo zq'],
  [-107, -107, 'R- RT RY Ru X4 Xv Xw Xy Yb Yk Yl Yt Yx ma mu mw'],
  [-101, -92, '\'a (t .u AU Ac Ad Ae Ag Ao Aq Au BT BU Ds EU Ec Ed Ee Eg Eo Eq Es Eu Ev Ey GV GY K3'],
  [-101, -92, 'Ks Kt OS Os Ox QS Qs Qx UA Ua Um Un Up Ur Us Ws Wu a3 eA ew ha hu hw na nu nw st su'],
  [-101, -92, 'sv sy vX yX'],
  [-96, 0, 'Sf'],
  [-93, -146, 'PY Z0 Z4 Z5 Z6 Za Zu fa fu'],
  [-42, -93, ',u JA Ja Jm Jn Jp Jr Js Pm Pn Pp Pr Ps bA bw k4 k7 ka pA pw t? tv ty va wX wc wd we'],
  [-42, -93, 'wg wo wq ya'],
  [0, 32, 'Sc Sd Se Sg So Sq rt'],
  [0, 65, 'k, k. k: k; ta'],
  [0, -56, 'CU Cc Cd Ce Cg Co Cq Wi'],
  [59, 126, 'KW KX KY fi fl ra'],
  [73, 70, '\'Z BA ba ea pa'],
  [99, 99, '!V !W !X !Y AS E: E; Ow Qw Rw V! W! X! Y! ca cf wC wG wO wQ zA zt zz'],
  [142, 140, 'Dw VZ Vv Vy Wv Wy j4 kx vm vn vp vr vz ym yn yp yr yz'],
  [191, 177, '4j Ab FV FW FX FY SA Z\' Z, Z. Z: Z; ZV f7 jj w: w; ww'],
  [197, 185, '!A \'T \'x 7X CW Cv Cw Cy K, K. K7 K: K; KV KZ Pt Pv Pw Py RA RX Rv Ry WT YT YW YX YY'],
  [197, 185, 'cv cy mj r0 r6 r9 rz t, t. t: t; tf tz uj x.'],
  [199, 201, '.x 6V E, E. LA LZ WY ct cw gj rx x\' x, x: x; z: z; zX zv zy'],
  [205, 232, ',A ,J ,Z ,x ;J ;Z ;w ;x ;z A! AA Ak Al TT WX X7 XT XW XY Xz hj nj qj'],
  [241, 221, '.A .J .Z 0v 0y 9v 9y :J :Z :w :x :z T\' TW TX TY kz v0 v6 v9 vf xy y0 y6 y9 yf'],
  [294, 310, '(v (y :t AX KA XA r\' r: r; ry vt vv vw vx vy xA xv yt yv yw yx yy'],
  [314, 304, ';t Ax TV V7 VT VW VX VY XV XZ YV ZA ZX f\' fv fy rv'],
  [393, 370, '.j :A :v :y Az B4'],
  [397, 390, '\'X \'v \'w \'y ,j 7V 7W ;A ;j ;v ;y A, A. A: A; AZ VV W7 WV WW X\' XX w\' wv wy'],
  [408, 410, ':j rf rw v\' v: v; y\' y: y;'],
  [500, 500, '\'V \'Y V\' Y\''],
  [527, 509, '(j'],
  [590, 589, '\'W W\''],
];

// Each code point is printable ASCII. Two small shared tables avoid
// substring allocation in the wrapping and truncation loops.
// Plain JS projects may never create a native label. Build the pair
// lookup only when a system face first needs measuring.
let pairs: Int16Array[] | undefined;
function pairTable() {
  const result = [new Int16Array(95 * 95), new Int16Array(95 * 95)];
  for (const [regular, bold, names] of adjustments) {
    for (const name of names.split(' ')) {
      const i = (name.charCodeAt(0) - 32) * 95 + name.charCodeAt(1) - 32;
      result[0][i] = regular;
      result[1][i] = bold;
    }
  }
  return result;
}

export function systemWidth(
  text: string,
  bold: boolean,
  size: number,
  fallback: (glyph: string) => number,
  onOrigin?: (x: number) => void
) {
  const weights = advances[Number(bold)];
  const deltas = (pairs ??= pairTable())[Number(bold)];
  let width = 0;
  let last = -1;
  let previous = -1;
  for (const glyph of text.normalize('NFC')) {
    const code = glyph === '\u00a0' ? 32 : glyph.charCodeAt(0);
    const index = (code > 126 ? glyph.normalize('NFD').charCodeAt(0) : code) - 32;
    const ascii = index >= 0 && index < 95;
    if (last >= 0) {
      const delta = previous >= 0 && ascii ? deltas[previous * 95 + index] : 0;
      width += Math.floor(((weights[last] + delta) * size) / 10000);
    }
    // The preceding advance includes the current glyph's pair adjustment.
    onOrigin?.(width);
    if (!ascii) width += fallback(glyph);
    last = ascii ? index : -1;
    // An accented glyph can receive kerning but starts a fresh pair.
    previous = code > 126 ? -1 : last;
  }
  if (last >= 0) width += Math.floor((weights[last] * size) / 10000);
  return width;
}
