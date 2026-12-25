import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import i18next from 'i18next';
 
const Category = ({ item,isRTL, onPress, isSelected ,catImagesPath}) => {
    const backgroundColor = isSelected ? '#d3d3d3' : 'white'; // Highlight color for selected category
    const textColor = isSelected ? 'black' : 'black'; // Text color
    // Search rows append the prefix count at index 6 (see Services/searchFacets);
    // a normal category row has no index 6, so no badge is shown.
    const count = item[6];
    const isAll = item[0] === '__searchAll';
    const isBack = item[0] === '__searchBack';
    const label = isAll
        ? i18next.t('all')
        : isBack
            ? (isRTL ? item[5] : item[1]) || i18next.t('all')
            : isRTL
                ? item[5] || item[1]
                : item[1] || item[5];

    return (
        <TouchableOpacity
            onPress={onPress}
            style={[
                styles.cat,
                { backgroundColor },
                isRTL ? styles.catRtl : styles.catLtr,
            ]}
        >
            <View style={styles.imageContainer} >
                {isAll ? (
                    <Ionicons name="apps" size={26} color="black" />
                ) : isBack ? (
                    <Ionicons
                        name={isRTL ? 'arrow-forward' : 'arrow-back'}
                        size={26}
                        color="black"
                    />
                ) : item[2] ? (
                    <Image
                        source={{ uri: catImagesPath + item[2] }}
                        style={styles.image}
                    />
                ) : (
                    <Ionicons name="cube-outline" size={26} color="#777" />
                )}
            </View>
            <Text
                numberOfLines={2}
                style={[
                    styles.title,
                    { color: textColor },
                    isRTL ? styles.titleRtl : styles.titleLtr,
                ]}
            >
            {label}
            </Text>
            {count !== undefined && count !== null && (
                <View style={[styles.countBadge, isRTL ? styles.countBadgeRtl : styles.countBadgeLtr]}>
                    <Text style={styles.countText}>{count}</Text>
                </View>
            )}
        </TouchableOpacity>
    );
};

/**
 * The Home chip of the category row (ItemView only - it is NOT the navbar Home,
 * which leaves for the Home screen). It takes the shopper back to the C1 list
 * with the default category selected, so it is only rendered when the row is
 * not already the C1 list. Same chip shape as a category, never "selected".
 */
const HomeCategory = ({ isRTL, onPress }) => (
    <TouchableOpacity
        onPress={onPress}
        style={[
            styles.cat,
            isRTL ? styles.catRtl : styles.catLtr,
        ]}
    >
        <View style={styles.imageContainer}>
            <Ionicons name="home" size={26} color="black" />
        </View>
        <Text
            numberOfLines={2}
            style={[
                styles.title,
                isRTL ? styles.titleRtl : styles.titleLtr,
            ]}
        >
            {i18next.t('homeChip')}
        </Text>
    </TouchableOpacity>
);

const CategoryList = ({ data, onCategoryPress, lastCatLevel, selectedId, catImagesPath, showHome, isRootList, onHomePress }) => {
    const lang = i18next.language;
    const isRTL = lang === 'ar';
    const listRef = useRef(null);
    const scrollAttempts = useRef(0);

    // Position the selected chip in the centre INSTANTLY (animated: false) so the
    // row appears already on the selected category - no visible scrolling.
    useEffect(() => {
        scrollAttempts.current = 0;
        if (!selectedId || !Array.isArray(data) || data.length === 0) return;
        const activeIndex = data.findIndex(
            (item) => item && (item[0] === selectedId || item[4] === selectedId)
        );
        if (activeIndex < 0) return;
        // Wait for the row to be laid out, then jump without animation.
        const raf = requestAnimationFrame(() => {
            if (!listRef.current) return;
            listRef.current.scrollToIndex({
                index: activeIndex,
                animated: false,
                viewPosition: 0.5,
            });
        });
        return () => cancelAnimationFrame(raf);
    }, [selectedId, data]);

    const renderCategory = ({ item }) => (
        <Category
            item={item}
            isRTL={isRTL}
            onPress={() => {
                onCategoryPress(item[0], item[1],item[5]); 
            }}
            isSelected={(lastCatLevel || isRootList) && selectedId === item[0]} 
            catImagesPath={catImagesPath}
        />
    );

    return (
        <View>
            <FlatList
                ref={listRef}
                data={data}
                renderItem={renderCategory}
                keyExtractor={(item) => item[4].toString()} 
                initialNumToRender={data.length}
                onScrollToIndexFailed={(info) => {
                    // Chips have variable widths: jump near the index instantly,
                    // then re-align once the row is measured - still no animation.
                    if (!listRef.current || scrollAttempts.current >= 3) return;
                    scrollAttempts.current += 1;
                    listRef.current.scrollToOffset({
                        offset: Math.max(0, info.averageItemLength * info.index),
                        animated: false,
                    });
                    const timer = setTimeout(() => {
                        if (listRef.current) {
                            listRef.current.scrollToIndex({
                                index: info.index,
                                animated: false,
                                viewPosition: 0.5,
                            });
                        }
                    }, 80);
                    return () => clearTimeout(timer);
                }}
                horizontal
                showsHorizontalScrollIndicator={false}
                ListHeaderComponent={
                    showHome ? (
                        <HomeCategory isRTL={isRTL} onPress={onHomePress} />
                    ) : null
                }
                style={[
                    styles.horizontalList,
                    isRTL && { alignSelf: 'flex-start', marginRight: 0, marginLeft: 'auto' }, // Align the whole FlatList container
                ]}
                contentContainerStyle={isRTL ? { flexDirection: 'row-reverse' } : {}}
            />
        </View>
    );
};


const styles = StyleSheet.create({
    title: {
        fontSize: 13,
        maxWidth: 110,
    },
    cat: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        marginHorizontal: 3,
        marginVertical: 2,
        borderRadius: 5,
        height: 58,
    },
    catLtr: {
        flexDirection: 'row',
    },
    catRtl: {
        flexDirection: 'row-reverse',
    },
    titleLtr: {
        marginLeft: 6,
        textAlign: 'left',
    },
    titleRtl: {
        marginRight: 6,
        textAlign: 'right',
    },
    imageContainer: {
        width: 52,
        height: 52,
        borderRadius: 26,
        overflow: 'hidden',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'white',
    },
      image: {
        width: '100%',          
        height: '100%',
        resizeMode:'stretch',
      },
    countBadge: {
        position: 'absolute',
        top: 2,
        right: 2,
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: '#CC071E',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 4,
    },
    countBadgeRtl: {
        right: undefined,
        left: 2,
    },
    countBadgeLtr: {
        left: undefined,
        right: 2,
    },
    countText: {
        color: '#fff',
        fontSize: 11,
        fontWeight: '700',
    },
    horizontalList: {
        paddingVertical: 2,
    },
});

export default CategoryList;
