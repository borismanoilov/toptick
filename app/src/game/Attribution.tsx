import { Linking, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native'

import { C, F } from './theme'

// Wording, spelling and link from https://brand.coingecko.com/resources/attribution-guide (on-chain data via the API).
export const ATTRIBUTION = 'Powered by Coingecko API'
const URL = 'https://www.coingecko.com/en/api/'

/** Required data credit. `link={false}` on the play screen only: a stray tap there would leave the app mid-trade. */
export function Attribution({ link = true, style }: { link?: boolean; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[s.txt, style]}>
      Powered by{' '}
      <Text style={link && s.link} suppressHighlighting accessibilityRole={link ? 'link' : undefined}
        onPress={link ? () => { Linking.openURL(URL).catch(() => {}) } : undefined}>Coingecko API</Text>
    </Text>
  )
}

const s = StyleSheet.create({
  txt: { fontFamily: F.r, color: C.dim, fontSize: 10 },
  link: { textDecorationLine: 'underline' },
})
