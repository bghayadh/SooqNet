import React, { useState} from "react";
import { StyleSheet, Text, View, TextInput, TouchableOpacity, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from 'expo-router';
import apiClient from '../../Services/apiClient';
import { useRouter } from "expo-router";
import AsyncStorage from '@react-native-async-storage/async-storage';
import BrandHeader from '../../Components/BrandHeader';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { normalizeLanguage, rememberProfileLanguage } from '../../Services/appLanguage';

const CreateAccount = () => {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [isDropdownVisible, setDropdownVisible] = useState(false);
  const {EmailAvailability,email } = useLocalSearchParams();
  const [emailAddress, setEmailAddress] = useState(email || "");
  const [usernameStatus, setUsernameStatus] = useState(null);
  const router = useRouter();
   const { t, i18n } = useTranslation(); 
  const lang = i18next.language;
  const isRTL = lang === 'ar'; 
  const [selectedGenderOption, setSelectedGenderOption] = useState(t('selectGender'));
  const genderOptions = [t('male'), t('female')];

   
  const handleRegister = async () => {
    if (!firstName || !lastName || !password || !emailAddress || !username || !mobileNumber) {
      alert(t('pleaseFillAllRequiredFieldStat'));
      return;
    }
    else{
      try {

        const response = await apiClient.post('/SaveSooqNetClientAccountDetails', new URLSearchParams({
          target:"NewClient",firstName,lastName,gender:selectedGenderOption,mobileNumber,email:emailAddress,username,password,
          preferredLanguage: normalizeLanguage(i18next.language),
        }));

        if (response.data.Status === "Success") {
          // The account exists now; log in once to create the server session.
          await apiClient.post('/cltLoginAuthentication', new URLSearchParams({ loginIdentifier: emailAddress, password }));

          await AsyncStorage.setItem('loginDetails', JSON.stringify({
            loginIdentifier: emailAddress,
            clientName: firstName+' '+lastName,
            isLoggedIn:"true",
            preferredLanguage: normalizeLanguage(i18next.language),
          }));
  
          router.push({
            pathname: '/screens/Login/MyAccount',
            params: {
              loggedClientFullName:firstName+' '+lastName,
              loginIdentifier:emailAddress,
            },
          });
        } else {
          Alert.alert("Registration Failed", response.data.Message || response.data.message || t('somethingWentWrong'));
        }
      } catch (error) {
        console.error("Error checking user status:", error);
        Alert.alert(t('unableToCheckEmailValidation'));
      }
    }
  };

  const handleLoginAction = async () => {
    if (!password) {
      Alert.alert("Input Required", t('enterYourPassword'));
    } 
    else {
      try {

        const response = await apiClient.post('/cltLoginAuthentication', new URLSearchParams({ loginIdentifier: emailAddress, password }));

        if (response.data.Message === "Success") {
          const preferredLanguage = await rememberProfileLanguage(
            response.data.preferredLanguage,
          );
          await AsyncStorage.setItem('loginDetails', JSON.stringify({
            loginIdentifier: emailAddress,
            clientName: response.data.clientName,
            isLoggedIn:"true",
            preferredLanguage: preferredLanguage,
          }));
  
          router.push({
            pathname: '/screens/Login/MyAccount',
            params: {
              loggedClientFullName:response.data.clientName,
              loginIdentifier:emailAddress,
            },
          });
        }  
        else {
          Alert.alert("Login Failed", response.data.Message || "Invalid credentials");
        }
       } catch (error) {
         console.error("Login Error:", error);
         Alert.alert("Error", t('somethingWentWrong'));
       }
    }
  };

  const checkUsernameAvailability = async () => {
    if (!username.trim()) {
      setUsernameStatus(null);  // Clear status if input is empty
      return; // Do nothing if the input is empty
    }
  
    try {
      const response = await apiClient.get('/CheckUsernameAvailability', {
        params: { username: username.trim() }
      });
  
      if (response.data.isAvailable ==="true") {
        setUsernameStatus({ available: true, message: "Username is available!" });
      } 
      else {
        setUsernameStatus({ available: false, message: "Username is already taken. Please choose another." });
      }
    } catch (error) {
      setUsernameStatus({ available: false, message: "Error checking username. Try again later." });
    }
  };
  
  const toggleDropdown = () => {
    setDropdownVisible(!isDropdownVisible);
  };

  const selectGenderOption = (option) => {
    setSelectedGenderOption(option);
    setDropdownVisible(false); // Close dropdown after selection
  };

  if (EmailAvailability === "false") {
    return (
      <KeyboardAwareScrollView
        style={styles.container}
        keyboardShouldPersistTaps="handled"
        bottomOffset={60}
      >
        <Text style={styles.header}>{t('signIn')}</Text>
  
        <Text style={styles.message}>
        {t('alreadyhaveAccount')}{" "}
        <Text style={{ fontWeight: "bold" }}>{emailAddress}</Text>  {t('pleaseEnterYoutPassword')}
      </Text>

        <View style={styles.inputWrapper}>
          <Text style={styles.label}> {t('password')} *</Text>
          <View style={[styles.inputContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
            <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder= {t('password')} secureTextEntry={!showPassword} />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
              <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={24} color="#777" />
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity style={styles.loginButton} onPress={handleLoginAction}>
          <Text style={styles.loginButtonText}>{t('loginn')}</Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>

    );
  
  }

  return (
    <><BrandHeader variant="bar" showBack showBrand={false} /><KeyboardAwareScrollView
      style={styles.container}
      contentContainerStyle={[styles.scrollViewContent, { paddingBottom: 24 }]}
      keyboardShouldPersistTaps="handled"
      bottomOffset={60}
    >
      <Text style={styles.header}>{t('createYourAccount')}</Text>

      <View style={styles.section}>
        <Text style={styles.sectionHeader}>{t('personalDetails')}</Text>

        <View style={styles.inputWrapper}>
        <Text style={styles.label}>{t('firstName')}</Text>
        <View style={[styles.inputContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <Ionicons name="person-outline" size={20} color="#555" style={styles.inputIcon} />
          <TextInput
            style={styles.inputWithIcon}
            value={firstName}
            onChangeText={setFirstName}
            placeholder= {t('firstName')}
          />
        </View>
        </View>

        <View style={styles.inputWrapper}>
        <Text style={styles.label}>{t('lastnNme')}</Text>
        <View style={[styles.inputContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <Ionicons name="person-outline" size={20} color="#555" style={styles.inputIcon} />
          <TextInput
            style={styles.inputWithIcon}
            value={lastName}
            onChangeText={setLastName}
            placeholder={t('lastnNme')}
          />
        </View>
        </View>


        <View style={styles.dropdownWrapper}>
          <Text style={styles.label}>{t('gender')}</Text>
          <TouchableOpacity onPress={toggleDropdown} style={styles.dropdownButton}>
            <View style={[styles.dropdownButtonContent,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <Text style={styles.dropdownButtonText}>{selectedGenderOption}</Text>
                <Ionicons name="caret-down-outline" size={14} color="black" />
            </View>
            </TouchableOpacity>

          {isDropdownVisible && (
            <View style={styles.dropdown}>
              {genderOptions.map((option, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.dropdownOption}
                  onPress={() => selectGenderOption(option)}
                >
                  <Text style={styles.dropdownOptionText}>{option}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <View style={styles.inputWrapper}>
        <Text style={styles.label}>{t('phoneNumber')}</Text>
        <View style={[styles.inputContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <Ionicons name="call-outline" size={20} color="#555" style={styles.inputIcon} />
          <TextInput
            style={styles.inputWithIcon}
            value={mobileNumber}
            onChangeText={setMobileNumber}
            placeholder={t('phoneNumber')}
          />
        </View>
        </View>

        <View style={styles.inputWrapper}>
        <Text style={styles.label}>{t('email')} </Text>
        <View style={[styles.inputContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <Ionicons name="mail-outline" size={20} color="#555" style={styles.inputIcon} />
          <TextInput
            style={styles.inputWithIcon}
            value={emailAddress}
            onChangeText={setEmailAddress}
            placeholder={t('email')} 
            editable={EmailAvailability !== "false"}
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </View>
        </View>

        <View style={styles.inputWrapper}>
        <Text style={styles.label}>{t('userName')} </Text>
        <View style={[styles.inputContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <Ionicons name="people-outline" size={20} color="#555" style={styles.inputIcon} />
          <TextInput
            style={styles.inputWithIcon}
            value={username}
            onChangeText={(text) => {
              setUsername(text);
              setUsernameStatus(null);  // Reset status when typing
            }}
            placeholder={t('userName')}
            onEndEditing={checkUsernameAvailability}
          />
        </View>
        {usernameStatus && (
          <Text style={[styles.usernameStatus, usernameStatus.available ? styles.availableText : styles.unavailableText]}>
            {usernameStatus.message}
          </Text>
        )}
      </View>

        <View style={styles.inputWrapper}>
        <Text style={styles.label}>{t('password')} </Text>
        <View style={[styles.inputContainer,{ flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <Ionicons name="lock-closed-outline" size={20} color="#555" style={styles.inputIcon} />
          <TextInput
            style={styles.inputWithIcon}
            value={password}
            onChangeText={setPassword}
            placeholder={t('password')}  secureTextEntry={!showPassword}
          />
          <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
            <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={24} color="#777" />
          </TouchableOpacity>
        </View>
        <Text style={styles.hint}>{t('passwordRule')}</Text>
        </View>

      </View>

      {/* Register Button */}
      <TouchableOpacity style={styles.button} onPress={handleRegister}>
        <Text style={styles.buttonText}>{t('register')}</Text>
      </TouchableOpacity>
    </KeyboardAwareScrollView></>

  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f9f9f9",
    padding: 20,
  },
  scrollViewContent: {
    paddingBottom: 100,
  },
  header: {
    fontSize: 28,
    fontWeight: "bold",
    textAlign: "center",
    color: "#333",
    marginBottom: 20,
  },
  section: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    backgroundColor: "#fff",
    padding: 15,
    marginBottom: 20,
  },
  sectionHeader: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 15,
  },
  inputWrapper: {
    marginBottom: 20,
  },
  label: {
    fontSize: 16,
    color: "#555",
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    padding: 12,
    fontSize: 16,
    height: 40,
    backgroundColor: "#fff",
  },
  dropdownWrapper: {
    marginBottom: 20,
  },
  dropdownButton: {
    borderWidth: 1,
    borderColor: "#ddd",
    padding: 10,
    backgroundColor: "#fff",
  },
  dropdownButtonText: {
    fontSize: 16,
    color: "#555",
  },
  dropdown: {
    borderWidth: 1,
    borderColor: "#ddd",
    backgroundColor: "#fff",
    marginTop: 5,
  },
  dropdownOption: {
    padding: 10,
  },
  dropdownOptionText: {
    fontSize: 16,
    color: "#555",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  inputGroup: {
    flex: 1,
    marginRight: 10,
  },
  map: {
    height: 200,
    borderRadius: 10,
    marginTop: 10,
  },
  button: {
    backgroundColor: "#007bff",
    padding: 15,
    borderRadius: 8,
    alignItems: "center",
  },
  buttonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
  dropdownButtonContent: {
    flexDirection: "row",
    alignItems: "center", 
    justifyContent: "space-between", 
  },
  dropdownButtonText: {
    fontSize: 16,
    color: "#555",
    marginRight: 8, 
  },
  inputWrapper: {
    marginBottom: 20,
  },
  inputWrapper: {
    marginBottom: 20,
  },
  label: {
    fontSize: 16,
    color: "#555",
    marginBottom: 8,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    paddingHorizontal: 10,
    backgroundColor: "#fff",
  },
  inputIcon: {
    marginRight: 10, 
  },
  inputWithIcon: {
    flex: 1, 
    fontSize: 16,
    paddingVertical: 8,
  },
  emailExistsContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    backgroundColor: "#f9f9f9",
  },
  emailMessage: {
    fontSize: 16,
    textAlign: "center",
    marginBottom: 20,
    color: "#333",
  },
  forgotPassword: {
    color: "#007bff",
    marginTop: 10,
  },
  disabledButton: {
    backgroundColor: "#d3d3d3",
  },
  disabledButtonText: {
    color: "#aaa",
  },
  message: {
    fontSize: 16,
    color: "#333",
    marginBottom: 30,
  },
  inputWrapper: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "500",
    marginBottom: 8,
    color: "#333",
  },
  hint: {
    marginTop: 6,
    color: "#6b7280",
    fontSize: 12,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    backgroundColor: "#fff",
    paddingHorizontal: 10,
  },
  input: {
    flex: 1,
    height: 50,
    fontSize: 16,
    color: "#333",
  },
  icon: {
    marginLeft: 10,
  },
  forgotPassword: {
    fontSize: 14,
    color: "#007bff",
    textDecorationLine: "underline",
    marginBottom: 30,
  },
  loginButton: {
    backgroundColor: "black",
    paddingVertical: 15,
    borderRadius: 8,
    alignItems: "center",
  },
  loginButtonText: {
    fontSize: 16,
    fontWeight: "500",
    color: "#fff",
  },
  usernameStatus: {
    fontSize: 14,
    marginTop: 5,
  },
  availableText: {
    color: "green",
  },
  unavailableText: {
    color: "red",
  },
});

export default CreateAccount;
