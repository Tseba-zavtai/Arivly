import { Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

export default function MembershipPrice({ price, regularPrice, badge, large = false, centered = false }: {
  price: string; regularPrice?: string; badge?: string; large?: boolean; centered?: boolean;
}) {
  const { colors } = useTheme();
  const discounted = !!regularPrice && !!badge && regularPrice !== price;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: centered ? 'center' : 'flex-start', marginVertical: 6 }}>
    {discounted && <Text accessibilityLabel={'Үндсэн үнэ ' + regularPrice} style={{ color: colors.textSecondary, textDecorationLine: 'line-through', fontSize: large ? 15 : 13 }}>{regularPrice}</Text>}
    <Text style={{ color: colors.primary, fontSize: large ? 28 : 18, fontWeight: '800' }}>{price}</Text>
    {discounted && <Text style={{ color: colors.primary, backgroundColor: colors.backgroundSecondary, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, fontSize: 12, fontWeight: '700' }}>{badge}</Text>}
  </View>;
}
