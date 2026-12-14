import '../global.css'

import { MartianMono_400Regular, MartianMono_600SemiBold, MartianMono_800ExtraBold, useFonts } from '@expo-google-fonts/martian-mono'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { View } from 'react-native'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { C } from '@/game/theme'

export default function Layout() {
  const [loaded] = useFonts({ MartianMono_400Regular, MartianMono_600SemiBold, MartianMono_800ExtraBold })
  return (
    <AppProviders>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        {loaded && <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'fade' }} />}
      </View>
    </AppProviders>
  )
}
