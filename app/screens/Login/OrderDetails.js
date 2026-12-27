import { useState, useEffect } from 'react';
import { View, Text, Image, StyleSheet, VirtualizedList, ActivityIndicator, Modal, TouchableOpacity, Pressable, useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ipAddress, port, webAppPath, url } from "@env";
import apiClient, { isAuthError } from '../../Services/apiClient';
import { MaterialIcons } from '@expo/vector-icons';
import Carousel from 'react-native-reanimated-carousel';
import BrandHeader from '../../Components/BrandHeader';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';

const OrderDetails = () => {
  //const [orderDetails, setOrderDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const {orderID} = useLocalSearchParams();
  const [orderDetails, setOrderDetails] = useState({ items: [], colorsImagesPath: '', itemImagesPath: '', relativePath: '' ,  OrderAllDetails: [], });
  /* The opened gallery: { title, images } — null while it is closed. */
  const [gallery, setGallery] = useState(null);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const { t, i18n } = useTranslation();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const lang = i18next.language;
  const isRTL = lang === 'ar';

  const cardWidth = Math.min(windowWidth * 0.92, 520);
  const carouselHeight = Math.max(220, Math.min(windowHeight * 0.55, cardWidth * 1.1));

  useEffect(() => {
    const fetchOrderDetails = async () => {
      try {
         const response = await apiClient.get('/GetSooqNetClientOrderDetails', {
          params: { orderID: orderID },
        });
        const {
          OrderItemsDetails = [],
          colorsImagesPath = '',
          itemImagesPath = '',
          relativePath = '0',
          OrderAllDetails = [],
        } = response.data || {};

        const fetchedItems = (Array.isArray(OrderItemsDetails) ? OrderItemsDetails : []).map((item) => ({
          id: item[0], 
          size: item[1], 
          color: item[2],
          qty: item[3],
          unitPrice: item[4],
          netPrice: item[5],
          totalPrice: item[6],
          discount: item[5] - item[4] !== 0 ? item[4] - item[5] : 0, // Discount calculation
          name: item[7],
          hiddenCat: item[8],
          imageName: item[9],
          arabicname: item[10],
          /* Appended by the server: the picture the line shows (the colour it
             was bought in when that colour has one), the whole gallery of the
             line, and the folder those names belong to. */
          displayImage: item[11],
          gallery: Array.isArray(item[12]) ? item[12] : [],
          imageBase: item[13],
        }));
        setOrderDetails({
          items: fetchedItems,
          colorsImagesPath,
          itemImagesPath,
          relativePath,
          OrderAllDetails: Array.isArray(OrderAllDetails) ? OrderAllDetails : [],
        });

      } catch (error) {
        // A 401 (expired session) is handled by apiClient's redirect to login.
        if (!isAuthError(error)) {
          console.error('Error fetching order details:', error);
          setOrderDetails({ items: [], colorsImagesPath: '', itemImagesPath: '', relativePath: '0', OrderAllDetails: [] });
        }
      } finally {
        setLoading(false);
      }
    };

    fetchOrderDetails();
  }, []);

  /* The image folders are System Settings values: item pictures live in
     imagesPath and a colour's pictures in colorImagesPath, so the folder is
     never guessed from the file name. */
  const mediaBase = (folder) => {
    const path = folder || '';
    if (!path) {
      return '';
    }
    return orderDetails.relativePath === '1'
      ? url + webAppPath + path
      : 'https://' + ipAddress + ':' + port + path;
  };

  /* The gallery of one order line: the pictures of the colour it was bought
     in when there are any, otherwise the item's own pictures. */
  const galleryNames = (item) => {
    if (Array.isArray(item.gallery) && item.gallery.length) {
      return item.gallery.filter((name) => name && String(name).trim() !== '');
    }
    return item.imageName ? [item.imageName] : [];
  };

  const imageBaseFor = (item) =>
    mediaBase(item.imageBase || orderDetails.colorsImagesPath || orderDetails.itemImagesPath);

  const imageUrls = (item) => {
    const base = imageBaseFor(item);
    return galleryNames(item).map((name) => base + name);
  };

  const displayImage = (item) => imageUrls(item)[0] || '';

  const openGallery = (item) => {
    const images = imageUrls(item);
    setGalleryIndex(0);
    setGallery({
      title: isRTL
        ? (item.name !== 'delivery' ? item.arabicname : t("delivery"))
        : (item.name !== 'delivery' ? item.name : t("delivery")),
      images,
    });
  };

  const closeGallery = () => setGallery(null);

  const getItemCount = () => (orderDetails?.items?.length ?? 0);

  const getItem = (data, index) => data[index];

  const renderItem = ({ item }) => {
    const uri = displayImage(item);
    const count = imageUrls(item).length;

    return (
      <Pressable
        onPress={() => openGallery(item)}
        style={[styles.itemContainer, isRTL && { flexDirection: 'row-reverse' }]}
        accessibilityRole="button"
        accessibilityLabel={t("itemImages")}
      >
        {uri ? (
          <View>
            <Image
              source={{ uri }}
              style={styles.itemImage}
              resizeMode="contain"
            />
            {count > 1 && (
              <View style={styles.imageCount}>
                <Text style={styles.imageCountText}>{count}</Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.noImageContainer}>
            <MaterialIcons name="image-not-supported" size={40} color="#aaa" />
            <Text style={styles.noImageText}>{t("noImage")}</Text>
          </View>
        )}
        <View style={styles.itemDetails}>
          <Text style={styles.itemName}>{isRTL ?
           (item.name !== 'delivery' ? item.arabicname : t("delivery")) :
           (item.name !== 'delivery' ? item.name : t("delivery")) }</Text>
          <View style={styles.gridContainer}>
          
            {item.hiddenCat=="false" && (
            <>
            <View style={[styles.gridItem, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("size")}:</Text>
              <Text style={styles.value}>{item.size}</Text>
            </View>
            <View style={[styles.gridItem, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("color")}: </Text>
              <Text style={styles.value}>{item.color}</Text>
            </View>
            </>
          )}
            <View style={[styles.gridItem, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("quantity")}</Text>
              <Text style={styles.value}>{item.qty}</Text>
            </View>
            <View style={[styles.gridItem, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("unitPrice")}:</Text>
              <Text style={styles.value}> {isRTL ? `${item.unitPrice} $` : `$${item.unitPrice}`}</Text>
            </View>
            {item.discount > 0 && (
               <View style={[styles.gridItem, isRTL && { flexDirection: 'row-reverse' }]}>
                <Text style={styles.label}>{t("discount")}:</Text>
                <Text style={[styles.value, styles.discount]}> {isRTL ? `- ${item.discount} $` : `$-${item.discount}`}</Text>
              </View>
            )}
             {item.hiddenCat=="false" && (
            <>
               <View style={[styles.gridItem, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("netPrice")}:</Text>
              <Text style={styles.value}>{isRTL ? `${item.netPrice} $` : `$${item.netPrice}`}</Text>
              </View>
            </>
          )}
            
            <View style={[styles.gridItem, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("total")}</Text>
              <Text style={styles.value}>{isRTL ? `${item.totalPrice} $` : `$${item.totalPrice}`}</Text>
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#007bff" style={styles.loader} />;
  }

  const orderHeader = orderDetails?.OrderAllDetails?.[0];
  const galleryImages = gallery ? gallery.images : [];

  return (
    <View style={styles.container}>
      <BrandHeader variant="bar" showBack showBrand={false} />
      {orderHeader ? (
        <>
      <View style={styles.orderInfo}>
            <Text style={styles.sectionTitle}>{t("orderSummary")}</Text>
            <View style={[styles.infoRow , isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("order")}:</Text>
              <Text style={styles.value}>{orderHeader[0]}</Text>
            </View>
            <View style={[styles.infoRow, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("orderDate")}:</Text>
              <Text style={styles.value}>{orderHeader[2]}</Text>
            </View>
            <View style={[styles.infoRow, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("deliveryStatus")}:</Text>
              <Text style={styles.value}>{t(orderHeader[1])} </Text>
            </View>
            <View style={[styles.infoRow, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.label}>{t("total")}</Text>
              <Text style={styles.value}>$ {orderHeader[3] || '0.00'} </Text>
            </View>
          </View>

          <VirtualizedList
            data={orderDetails.items}
            contentContainerStyle={{ paddingBottom: 24 }}
            initialNumToRender={4}
            renderItem={renderItem}
            keyExtractor={(item) => item.id.toString()}
            getItemCount={getItemCount}
            getItem={getItem}
          />
        </>
      ) : (
        <Text style={styles.noOrders}>{t("noOrderDetailsFoundStat")}</Text>
      )}

      {/* Tapping an item opens its pictures: the colour it was bought in when
          that colour has pictures, otherwise the item's own. */}
      <Modal
        visible={gallery !== null}
        transparent
        animationType="fade"
        onRequestClose={closeGallery}
      >
        <View style={styles.galleryBackdrop}>
          <View style={[styles.galleryCard, { width: cardWidth }]}>
            <View style={[styles.galleryHead, isRTL && { flexDirection: 'row-reverse' }]}>
              <Text style={styles.galleryTitle} numberOfLines={2}>
                {gallery?.title || t("itemImages")}
              </Text>
              <TouchableOpacity
                onPress={closeGallery}
                style={styles.galleryClose}
                accessibilityRole="button"
                accessibilityLabel={t("close")}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <MaterialIcons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            {galleryImages.length > 0 ? (
              <>
                <Carousel
                  key={galleryImages.join('|')}
                  width={cardWidth}
                  height={carouselHeight}
                  data={galleryImages}
                  loop={galleryImages.length > 1}
                  autoPlay={false}
                  scrollAnimationDuration={350}
                  onSnapToItem={(index) => setGalleryIndex(index)}
                  renderItem={({ item }) => (
                    <Image source={{ uri: item }} style={styles.galleryImage} resizeMode="contain" />
                  )}
                />
                {galleryImages.length > 1 && (
                  <View style={styles.galleryCounter}>
                    <Text style={styles.galleryCounterText}>
                      {galleryIndex + 1} / {galleryImages.length}
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <View style={styles.noImageContainer}>
                <MaterialIcons name="image-not-supported" size={40} color="#aaa" />
                <Text style={styles.noImageText}>{t("noImage")}</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    backgroundColor: '#fff',
  },
  orderInfo: {
    marginBottom: 20,
    padding: 20,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3, 
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 16,
    textAlign: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  label: {
    fontSize: 16,
    color: '#555',
    fontWeight: '600',
  },
  value: {
    fontSize: 16,
    color: '#333',
    fontWeight: '500',
  },
  OrderTotalValue: {
    fontSize:16,
    fontWeight: 'bold',
  },
  
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start', // Align items to the top
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderColor: '#ddd',
    paddingRight: 10,
  },
  itemImage: {
    width: 120,
    height: 120,
    marginRight: 16,
    resizeMode: 'contain',
    borderRadius: 8,
    marginTop:20,
  },
  /* How many pictures the item has; the popup shows them all. */
  imageCount: {
    position: 'absolute',
    bottom: 4,
    right: 8,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
  },
  imageCountText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    fontWeight: 'bold',
    fontSize: 16,
    marginBottom: 10,
    color: '#333',
  },
  gridContainer: {
    flexDirection: 'column', // Align items vertically
  },
  gridItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 14,
    color: '#555',
    width: '40%',
  },
  value: {
    fontWeight: 'bold',
    color: '#333',
    width: '55%',
    textAlign: 'right',
  },
  totalValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'right',
    textDecorationLine: 'underline',
  },
  discount: {
    color: 'red',
    fontWeight: 'bold',
  },
  loader: {
    marginTop: 50,
  },
  noOrders: {
    fontSize: 18,
    textAlign: 'center',
    marginTop: 20,
    color: '#555',
  },
  noImageContainer: {
    width: 120,
    height: 120,
    marginRight: 16,
    borderRadius: 8,
    backgroundColor: '#f2f2f2',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  noImageText: {
    fontSize: 12,
    color: '#777',
    marginTop: 5,
  },
  galleryBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  galleryCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    overflow: 'hidden',
  },
  galleryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#eee',
  },
  galleryTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#333',
  },
  galleryClose: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  galleryImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#fff',
  },
  galleryCounter: {
    position: 'absolute',
    bottom: 10,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  galleryCounterText: {
    color: '#fff',
    fontSize: 12,
  },
  
});

export default OrderDetails;
