import React from 'react'
import Svg, {
  Path,
  Ellipse,
  Defs,
  LinearGradient,
  Stop,
  G,
  Rect,
} from 'react-native-svg'

export function Mark({ size = 34 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {Array.from({ length: 12 }, (_, i) => (
        <Rect
          key={i}
          x="17.7"
          y="0.8"
          width="4.6"
          height="15.5"
          rx="2.3"
          fill="#e25426"
          transform={'rotate(' + i * 30 + ' 20 20)'}
        />
      ))}
    </Svg>
  )
}

export function Dawn({ compact }) {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 900 166"
      preserveAspectRatio="none"
    >
      <Defs>
        <LinearGradient id="sky" x1="0%" x2="100%" y1="0%" y2="60%">
          <Stop offset="0" stopColor="#fbf2e1" />
          <Stop offset=".5" stopColor="#ffe8cf" />
          <Stop offset="1" stopColor="#ffaf88" />
        </LinearGradient>
      </Defs>
      <Rect width="900" height="166" fill="url(#sky)" />
      <G transform={compact ? 'translate(80 20) scale(0.94 0.88)' : ''}>
        <Ellipse cx="718" cy="87" rx={compact ? 74 : 54} ry={compact ? 40 : 54} fill="#fffbde" />
        <Path
          d="M370 164 Q495 82 557 98 T690 90 T934 89 V180 H370Z"
          fill="#ffc195"
        />
        <Path
          d="M390 180 Q520 76 646 107 C732 128 810 19 943 37 L940 180Z"
          fill="#f69061"
        />
        <Path
          d="M220 180 Q459 103 570 120 T731 111 C843 65 876 104 950 62 V180Z"
          fill="#ea7147"
        />
        <Path d="M442 180 Q526 108 660 136 T937 80 V180Z" fill="#c94d31" />
        <Path d="M645 180 Q799 110 954 125 L948 180Z" fill="#873935" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <Path
            key={i}
            d={'M485 ' + (160 + i * 6) + ' q65 -44 180 -19 t264 -48'}
            stroke="#f79c6f"
            strokeWidth=".8"
            fill="none"
            opacity=".52"
          />
        ))}
        <Path
          d="M575 47q9 -2 14 5q1 -7 10 -10 M620 33q7 0 10 4q2 -5 8 -6 M610 66q6 -1 9 3q3 -5 7 -6"
          stroke="#753e2c"
          strokeWidth="1.7"
          strokeLinecap="round"
          fill="none"
        />
      </G>
    </Svg>
  )
}
