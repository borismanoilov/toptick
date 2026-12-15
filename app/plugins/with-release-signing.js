// Signs release builds with a keystore that lives OUTSIDE the repo.
// Looks for a properties file at $TOPTICK_KEYSTORE_PROPS or ~/toptick-keys/keystore.properties with:
//   storeFile, storePassword, keyAlias, keyPassword
// If it is missing, release builds fall back to the debug key so anyone can still build the app.
const { withAppBuildGradle } = require('expo/config-plugins')

const LOAD = `
def releaseProps = new Properties()
def releasePropsFile = file(System.getenv('TOPTICK_KEYSTORE_PROPS') ?: System.getProperty('user.home') + '/toptick-keys/keystore.properties')
if (releasePropsFile.exists()) releasePropsFile.withInputStream { releaseProps.load(it) }

android {`

const CONFIG = `signingConfigs {
        if (releaseProps.storeFile) {
            release {
                storeFile file(releaseProps.storeFile)
                storePassword releaseProps.storePassword
                keyAlias releaseProps.keyAlias
                keyPassword releaseProps.keyPassword
            }
        }`

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents
    if (g.includes('releaseProps')) return c
    g = g.replace(/\nandroid \{/, () => LOAD).replace('signingConfigs {', () => CONFIG)
    const at = g.indexOf('release {', g.indexOf('buildTypes {'))
    if (at < 0) throw new Error('with-release-signing: release build type not found')
    g = g.slice(0, at) + g.slice(at).replace('signingConfig signingConfigs.debug', "signingConfig releaseProps.storeFile ? signingConfigs.release : signingConfigs.debug")
    c.modResults.contents = g
    return c
  })
