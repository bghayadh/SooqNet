import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';  
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';  // Importing useTranslation hook
import { useKeyboardVisible } from '../Components/KeyboardScreen';

/*
 * Rendered once by app/_layout.js, so the active tab is derived from the route
 * and no screen passes it any more. This preserves the old highlighting exactly:
 * Home -> home, Basket -> basket, MyAccount/PaymentMethods -> myaccount, all
 * other screens -> no highlighted tab.
 */
const tabForPath = (pathname) => {
  const p = String(pathname || '');
  if (p === '/' || p === '' || p.startsWith('/screens/HomePage')) return 'home';
  if (p.startsWith('/screens/Basket')) return 'basket';
  if (
    p.startsWith('/screens/Login/MyAccount') ||
    p.startsWith('/screens/Login/PaymentMethods')
  ) {
    return 'myaccount';
  }
  return '';
};

const Navbar = () => { 
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loggedClientFullName, setLoggedClientFullName] = useState("");
  const [loginIdentifier, setLoginIdentifier] = useState("");
  // Number of pieces in the basket (sum of every line's quantity), not the
  // number of lines. The cart lives in AsyncStorage ("cartData"), written by
  // AddToCartView.js and Basket.js, so it is read here instead of being pushed
  // through props from fifteen different screens.
  const [basketCount, setBasketCount] = useState(0);
  const { t, i18n } = useTranslation();
  const lang =i18next.language;
  const isRTL = lang === 'ar';
  const activetab = tabForPath(pathname);

  const readBasketCount = useCallback(async () => {
    try {
      const storedCartData = await AsyncStorage.getItem("cartData");
      const cartArray = storedCartData ? JSON.parse(storedCartData) : [];
      if (!Array.isArray(cartArray)) {
        setBasketCount(0);
        return;
      }
      const total = cartArray.reduce((sum, line) => {
        // The cart line stores the quantity as `quentity` (spelling kept from
        // AddToCartView.js); `quantity` is accepted as a fallback so a line
        // written by an older build is still counted.
        const quantity = Number(line?.quentity ?? line?.quantity ?? 0);
        return sum + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0);
      }, 0);
      setBasketCount(total);
    } catch (error) {
      // A malformed cart must never break the navigation bar.
      console.error("Error reading the basket count:", error);
      setBasketCount(0);
    }
  }, []);

  /*
   * The navbar now lives for the whole app, so a single interval keeps the
   * basket badge live (there is no per-screen focus event any more).
   */
  useEffect(() => {
    readBasketCount();
    const timer = setInterval(readBasketCount, 1000);
    return () => clearInterval(timer);
  }, [readBasketCount]);

  
  useEffect(() => {
    const checkLoginStatus = async () => {
      try {
        const storedLoginDetails = await AsyncStorage.getItem('loginDetails');
      
        if (storedLoginDetails) {
          const userData = JSON.parse(storedLoginDetails);
          if (userData.isLoggedIn === "true") {
            setLoggedClientFullName(userData.clientName);
            setLoginIdentifier(userData.loginIdentifier);
            setIsLoggedIn(true);
            return;
          }
        }
        // Not logged in (or the flag was cleared): reset, because this
        // component now stays mounted across screens.
        setIsLoggedIn(false);
        setLoggedClientFullName("");
        setLoginIdentifier("");
      } catch (error) {
        console.error("Error reading login data:", error);
        setIsLoggedIn(false);
        setLoggedClientFullName("");
        setLoginIdentifier("");
      }
    };
    checkLoginStatus();
  }, [pathname]);

  // Keeps the old behaviour: the bar disappears while the keyboard is open.
  if (keyboardVisible) return null;

  return (
<View style={[styles.navbar, { flexDirection: isRTL ? 'row-reverse' : 'row', paddingBottom: 4 + insets.bottom }]}>
  {/* Home Button */}
      <TouchableOpacity 
        style={[styles.navItemContainer]} 
        onPress={() => router.push('/screens/HomePage')}
      >
        <Ionicons 
          name="home"  // Use home icon
          size={24}  // Adjust size
          color={activetab === 'home' ? 'black' : '#aaa'}  
        />
        <Text style={[styles.navItem, activetab === 'home' && styles.activeText]}>
       {t('home')}
        </Text>
      </TouchableOpacity>

      {/* Basket Button */}
      <TouchableOpacity 
        style={[styles.navItemContainer]}  
        onPress={() => router.push('/screens/Basket')}
      >
        <View style={styles.basketIconWrap}>
          <Ionicons 
            name="cart"  // Use shopping cart icon
            size={24}  // Adjust size
            color={activetab === 'basket' ? 'black' : '#aaa'}  
          />
          {/* Red counter: total pieces in the basket. Hidden when empty. */}
          {basketCount > 0 && (
            <View
              style={[
                styles.basketBadge,
                isRTL ? styles.basketBadgeRtl : styles.basketBadgeLtr,
              ]}
            >
              <Text style={styles.basketBadgeText}>
                {basketCount > 99 ? "99+" : basketCount}
              </Text>
            </View>
          )}
        </View>
        <Text style={[styles.navItem, activetab === 'basket' && styles.activeText]}> 
        {t('basket')}
        </Text>
      </TouchableOpacity>

       {/* Conditionally render Login or My Account */}
       {isLoggedIn ? (
        <TouchableOpacity 
          style={[styles.navItemContainer]}  
          onPress={() => router.push({   pathname: '/screens/Login/MyAccount',
            params: {
              loggedClientFullName:loggedClientFullName,loginIdentifier:loginIdentifier,
            },
           })        
        }

        
        >
          <Ionicons 
            name="person" 
            size={24}
            color={activetab === 'myaccount' ? 'black' : '#aaa'}
          />
          <Text style={[styles.navItem, activetab === 'myaccount' && styles.activeText]}>
            {t("myaccount")}
          </Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity 
          style={[styles.navItemContainer]}  
          onPress={() => router.push('/screens/Login/LoginView')}
        >
          <Ionicons 
            name="person"
            size={24}
            color={activetab === 'login' ? 'black' : '#aaa'}
          />
          <Text style={[styles.navItem, activetab === 'login' && styles.activeText]}>
          {t('login')}
          </Text>
        </TouchableOpacity>
      )}


    </View>
  );
};

const styles = StyleSheet.create({
  navbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: 'white',
    /*
     * The vertical padding is what keeps the icons off the top border. It used
     * to be paddingVertical: 3, which left the icon ~5px under the line and the
     * counter (which hangs above the icon) pressed against it. Top gets more
     * than bottom on purpose: the badge needs that room.
     */
    paddingTop: 10,
    paddingBottom: 4,
    paddingHorizontal: 20,  
    borderTopWidth: 2,
    borderColor: '#ddd',
    elevation: 10,  
    zIndex: 10,
  },
  navItemContainer: {
    alignItems: 'center',
    paddingVertical: 0,  
    paddingHorizontal: 5,  
  },
  navItem: {
    color: '#aaa',  
    fontSize: 11,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    lineHeight: 14,
  },
 
  activeText: {
    color: 'black',  
  },

  /*
   * Basket counter. Standard e-commerce placement: the counter sits on the
   * icon's top-right corner (top-left in Arabic, because the whole bar flips).
   * It is deliberately NOT centred on the icon and NOT on the left: centring
   * hides the cart glyph, and the left side is the "start" of the tab, which
   * collides with the previous tab and reads backwards in LTR.
   *
   * Size follows the platform standard for a numeric counter: 20px tall with
   * 12px bold digits. 18 was still small in the hand, and the icon is 24 so the
   * counter stays clearly smaller than the thing it belongs to.
   *
   * `top: -7` (not -9) because the bar now carries 10px of top padding: the
   * badge clears the top border by ~3px instead of sitting on it.
   *
   * The white ring is what gives the gap: a badge can never float completely
   * outside the icon in a tab bar this narrow, so the 2px ring separates the
   * red circle from the cart outline and the cart stays readable.
   */
  basketIconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  basketBadge: {
    position: 'absolute',
    top: -7,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: '#d32f2f',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  basketBadgeLtr: {
    right: -10,
  },
  basketBadgeRtl: {
    left: -10,
  },
  basketBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
    lineHeight: 14,
    // Android adds font padding, which pushes a 12px glyph off centre in a 20px
    // circle; these two lines centre it on both platforms.
    includeFontPadding: false,
    textAlignVertical: 'center',
    textAlign: 'center',
  },
});

export default Navbar;
