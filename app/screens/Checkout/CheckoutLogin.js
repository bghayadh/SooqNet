import React, { useState } from 'react';
import { BackHandler } from 'react-native';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import apiClient from '../../Services/apiClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { applyAppLanguage, rememberProfileLanguage } from '../../Services/appLanguage';
import BrandHeader from '../../Components/BrandHeader';
import { Ionicons } from "@expo/vector-icons";


const CheckoutLogin = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();
  const { t, i18n } = useTranslation(); 

  const lang = i18next.language;
  const isRTL = lang === 'ar'; 

  /* This code to handle the pressing for android hardware back button properly, actually we needed this code
  certainly because of the Arabic language, because the back button is not working fine in arabic language.

  The reason for using useCallback is to avoid executing the code when re-rending any component in the screen.
  */
  useFocusEffect(
    React.useCallback(() => {
      const onBackPress = () => {
        // Go back if possible
        if (router.canGoBack()) {
          router.back();
          return true; // We handled it
        }
        return false; // Let OS handle (e.g., exit app)
      };

      const backHandlerSubscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);

      return () => backHandlerSubscription.remove();
    }, [])
  );  

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert('Error', t('PleaseEmailandPasswordStat'));
      return;
    }
    try {
      const response = await apiClient.post('/cltLoginAuthentication', new URLSearchParams({ loginIdentifier: email, password }));

      if (response.data.Message === "Success") {
        const preferredLanguage = await rememberProfileLanguage(
          response.data.preferredLanguage,
        );

        await AsyncStorage.setItem('loginDetails', JSON.stringify({
          loginIdentifier: email,
          clientName: response.data.clientName,
          isLoggedIn:"true",
          preferredLanguage: preferredLanguage,
        }));

        // Keep the customer inside checkout: the translations follow the
        // profile immediately, the native direction on the next app start.
        await applyAppLanguage(preferredLanguage, { reload: false });

        router.push('/screens/Checkout/Checkout');
      } 
      else {
        Alert.alert("Login Failed", response.data.Message || "Invalid credentials");
      }
    } catch (error) {
      console.error("Login Error:", error);
      Alert.alert("Error", "Something went wrong. Please try again.");
    }
  };

  const handleRegister = () => {
    router.push({ pathname: '/screens/Login/CreateAccount' })
  };

  const handleGuestLogin = () => {
    try{
    router.push('/screens/Checkout/Checkout');
  }
  catch{
    Alert.alert("Error", "Something went wrong. Please try again.");
  }
  };

  return (
    <KeyboardAwareScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      bottomOffset={60}
    >
      <BrandHeader variant="auth" />
      <Text style={styles.title}>{t('signInStat')}</Text>

      <TextInput
        style={styles.input}
        placeholder={t('email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
      />

      <View style={[styles.passwordRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <TextInput
          style={styles.passwordInput}
          placeholder={t('password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
        />
        <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
          <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={24} color="#777" />
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.button} onPress={handleLogin}>
        <Text style={styles.buttonText}>{t('loginn')}</Text>
      </TouchableOpacity>

      <View style={[styles.registerContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <Text style={styles.registerText}>{t('noAccountStat')}</Text>
        <TouchableOpacity onPress={handleRegister}>
          <Text style={[styles.registerLink, { marginLeft: isRTL ? 0 : 8, marginRight: isRTL ? 8 : 0 }]}>{t('register')}</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.guestButton} onPress={handleGuestLogin}>
        <Text style={styles.guestButtonText}>{t('coninueasGuest')}</Text>
      </TouchableOpacity>
    </KeyboardAwareScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#f7f7f7',
  },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    padding: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: 'normal',
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  input: {
    width: '100%',
    height: 50,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingLeft: 15,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#ccc',
    marginBottom:20,
  },
  passwordRow: {
    width: '100%',
    height: 50,
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#ccc',
    paddingHorizontal: 15,
    alignItems: 'center',
    marginBottom: 20,
  },
  passwordInput: {
    flex: 1,
    height: 50,
    fontSize: 16,
  },
  button: {
    width: '100%',
    height: 50,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
    marginBottom: 20,
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  registerContainer: {
    flexDirection: 'row',
    marginBottom: 30,
  },
  registerText: {
    fontSize: 16,
    color: '#888',
  },
  registerLink: {
    fontSize: 16,
    color: '#007bff',
    fontWeight: 'bold',
  },
  guestButton: {
    width: '100%',
    height: 50,
    backgroundColor: '#ddd',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
  },
  guestButtonText: {
    color: '#333',
    fontSize: 18,
    fontWeight: 'bold',
  },
});

export default CheckoutLogin;
