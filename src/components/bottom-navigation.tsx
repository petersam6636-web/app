import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export type BottomNavigationTab = 'home' | 'update' | 'settings';

type BottomNavigationProps = {
  activeTab?: BottomNavigationTab;
  className?: never;
  style?: StyleProp<ViewStyle>;
  onHomePress?: () => void;
  onUpdatePress?: () => void;
  onSettingsPress?: () => void;
  onHomeClick?: () => void;
  onUpdateClick?: () => void;
  onSettingsClick?: () => void;
};

const tabs = [
  { name: 'Home', tab: 'home' as const, icon: 'home-outline' as const },
  { name: 'Update', tab: 'update' as const, icon: 'refresh-outline' as const },
  { name: 'Settings', tab: 'settings' as const, icon: 'settings-outline' as const },
];

export default function BottomNavigation({
  activeTab = 'home',
  style,
  onHomePress,
  onUpdatePress,
  onSettingsPress,
  onHomeClick,
  onUpdateClick,
  onSettingsClick,
}: BottomNavigationProps) {
  const scheme = useColorScheme();
  const dark = scheme === 'dark';
  const activeIndex = tabs.findIndex((item) => item.tab === activeTab);
  const [trackWidth, setTrackWidth] = useState(0);
  const slide = useRef(new Animated.Value(activeIndex)).current;

  useEffect(() => {
    Animated.spring(slide, {
      toValue: activeIndex,
      speed: 20,
      bounciness: 5,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, slide]);

  const handleLayout = (event: LayoutChangeEvent) => {
    setTrackWidth(event.nativeEvent.layout.width);
  };

  const indicatorWidth = trackWidth / 3;
  const indicatorX = slide.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0, indicatorWidth, indicatorWidth * 2],
  });

  const callbacks = [
    onHomePress ?? onHomeClick,
    onUpdatePress ?? onUpdateClick,
    onSettingsPress ?? onSettingsClick,
  ];

  return (
    <View style={[styles.container, style]} pointerEvents="box-none">
      <View
        style={[
          styles.navigation,
          dark ? styles.navigationDark : styles.navigationLight,
        ]}>
        <View style={styles.track} onLayout={handleLayout}>
          <Animated.View
            style={[
              styles.indicator,
              dark ? styles.indicatorDark : styles.indicatorLight,
              {
                width: `${100 / 3}%`,
                transform: [{ translateX: indicatorX }],
              },
            ]}>
            <View style={dark ? styles.reflectionDark : styles.reflectionLight} />
            <View style={[styles.glow, dark ? styles.glowDark : styles.glowLight]} />
          </Animated.View>

          {tabs.map((item, index) => {
            const isActive = index === activeIndex;
            return (
              <Pressable
                key={item.tab}
                accessibilityRole="tab"
                accessibilityLabel={item.name}
                accessibilityState={{ selected: isActive }}
                onPress={callbacks[index]}
                style={({ pressed }) => [
                  styles.item,
                  pressed && styles.itemPressed,
                ]}>
                <Ionicons
                  name={item.icon}
                  size={20}
                  color={
                    isActive
                      ? dark
                        ? '#F5F3FF'
                        : '#7C3AED'
                      : dark
                        ? '#AAA3BB'
                        : '#706B80'
                  }
                />
                <Text
                  style={[
                    styles.label,
                    isActive
                      ? dark
                        ? styles.labelActiveDark
                        : styles.labelActiveLight
                      : dark
                        ? styles.labelDark
                        : styles.labelLight,
                  ]}>
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 18,
  },
  navigation: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: 4,
  },
  navigationLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderColor: 'rgba(232, 226, 240, 0.9)',
  },
  navigationDark: {
    backgroundColor: 'rgba(21, 18, 37, 0.94)',
    borderColor: '#302844',
  },
  track: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
  },
  indicator: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
  indicatorLight: {
    backgroundColor: '#F8F7FC',
    borderColor: 'rgba(124, 58, 237, 0.15)',
  },
  indicatorDark: {
    backgroundColor: '#302844',
    borderColor: 'rgba(167, 139, 250, 0.25)',
  },
  reflectionLight: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: 0,
    height: 1,
    backgroundColor: 'rgba(124, 58, 237, 0.2)',
  },
  reflectionDark: {
    position: 'absolute',
    left: 20,
    right: 20,
    top: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  glow: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  glowLight: {
    right: -12,
    top: -16,
    backgroundColor: 'rgba(167, 139, 250, 0.16)',
  },
  glowDark: {
    right: -12,
    top: -16,
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
  },
  item: {
    zIndex: 2,
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  itemPressed: {
    opacity: 0.72,
  },
  label: {
    fontSize: 10,
    letterSpacing: 0.3,
  },
  labelLight: {
    color: '#706B80',
  },
  labelDark: {
    color: '#AAA3BB',
  },
  labelActiveLight: {
    color: '#7C3AED',
    fontWeight: '700',
  },
  labelActiveDark: {
    color: '#F5F3FF',
    fontWeight: '700',
  },
});
