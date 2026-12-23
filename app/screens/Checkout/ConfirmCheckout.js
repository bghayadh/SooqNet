import React, { useEffect } from 'react';
import { View, Text, StyleSheet, BackHandler } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router'; 
import AsyncStorage from '@react-native-async-storage/async-storage'; // Import AsyncStorage
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import BrandHeader from '../../Components/BrandHeader';
import { formatMoney } from '../../Services/appSettings';

const ConfirmCheckout = () => {
  const router = useRouter(); 
  const { shippingMethod, collectionStoreName, orderId, deliveryCharge, totalAmount, currency } = useLocalSearchParams();
  const { t, i18n } = useTranslation(); 

  const lang = i18next.language;
  const isRTL = lang === 'ar';
  // Expo Router can hand a repeated parameter back as an array.
  const orderNumber = Array.isArray(orderId) ? orderId[0] : orderId;

  useEffect(() => {
    const backAction = () => {
      router.push('/screens/HomePage');
      return true; 
    };

    const backHandlerSubscription = BackHandler.addEventListener('hardwareBackPress', backAction);

    return () => {
      backHandlerSubscription.remove();
    };
  }, [router]);

  useEffect(() => {
    const clearCartData = async () => {
      try {
        await AsyncStorage.removeItem('cartData');
        console.log('Cart data has been cleared.');
      } catch (error) {
        console.error('Error clearing cart data:', error);
      }
    };

    clearCartData(); 

  }, []); 

  return (
    <View style={styles.container}>
      <BrandHeader variant="auth" />
      <Text style={styles.header}>{t('orderConfirmation')}</Text>

      {orderNumber ? (
        <Text style={[styles.orderNumber, isRTL && styles.orderNumberRTL]}>
          {t('orderNumber')}: {orderNumber}
        </Text>
      ) : null}
      
      <Text style={styles.message}>
      {t('orderRecievedStat')}
      </Text>
      
      <Text style={styles.thankYou}>
      {t('thanksStat')}
      </Text>

      {shippingMethod === 'click_collect' && collectionStoreName ? (
        <Text style={styles.collectionMessage}>
          {t('collectionMessage', { store: collectionStoreName })}
        </Text>
      ) : null}
      {deliveryCharge !== undefined && deliveryCharge !== '' ? (
        <Text style={styles.collectionMessage}>
          {t('shippingFee')}: {formatMoney(deliveryCharge, currency)}
        </Text>
      ) : null}
      {totalAmount !== undefined && totalAmount !== '' ? (
        <Text style={styles.collectionMessage}>
          {t('total')}: {formatMoney(totalAmount, currency)}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    padding: 20,
  },
  header: {
    fontSize: 20,
    fontWeight: 'normal',
    color: '#666',
    marginBottom: 24,
  },
  orderNumber: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#00757c',
    marginBottom: 16,
    paddingHorizontal: 20,
  },
  orderNumberRTL: {
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  message: {
    fontSize: 18,
    textAlign: 'center',
    color: '#333', 
    marginBottom: 20,
    paddingHorizontal: 20, 
  },
  thankYou: {
    fontSize: 16,
    color: '#555', 
    fontStyle: 'italic',
    marginBottom: 30,
  },
  collectionMessage: {
    fontSize: 17,
    fontWeight: 'bold',
    textAlign: 'center',
    color: '#2a9d8f',
    marginBottom: 30,
    paddingHorizontal: 20,
  },
});

export default ConfirmCheckout;
