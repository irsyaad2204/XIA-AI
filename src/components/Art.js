import React from 'react'

import {
  View,
  Image
} from 'react-native'

const logo = require('../../assets/xia-agent-logo.png')

export function Mark({size=42}) {

  return (
    <Image
      source={logo}
      resizeMode="contain"
      style={{
        width:size,
        height:size
      }}
      accessibilityLabel="Logo XIA Agent"
    />
  )
}

export function Dawn({compact}) {

  return (

    <View
      pointerEvents="none"
      style={{
        flex:1,
        overflow:'hidden',
        backgroundColor:'#17243f'
      }}
    >

      <View style={{
        position:'absolute',
        right:compact?-92:-48,
        top:-110,
        width:330,
        height:330,
        borderRadius:165,
        backgroundColor:'#42388b',
        opacity:0.65
      }}/>

      <View style={{
        position:'absolute',
        right:compact?-110:18,
        top:compact?-88:-70,
        width:220,
        height:220,
        borderRadius:110,
        borderWidth:1,
        borderColor:'#8479ea',
        opacity:0.6
      }}/>

      <View style={{
        position:'absolute',
        right:compact?-130:55,
        bottom:-120,
        width:250,
        height:250,
        borderRadius:125,
        backgroundColor:'#087e91',
        opacity:0.25
      }}/>

      <View style={{
        position:'absolute',
        right:compact?-48:116,
        bottom:-60,
        width:190,
        height:190,
        borderRadius:95,
        borderWidth:1,
        borderColor:'#49c9dc',
        opacity:0.55
      }}/>

    </View>

  )
}
