import {
  ScrollView,
  Text,
  View,
  Pressable,
  I18nManager,
  Alert,
} from "react-native";
import { useState } from "react";
import { RouteGuard } from "@/components/route-guard";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import * as Haptics from "expo-haptics";
import * as Print from "expo-print";
import {
  generateMonthlyInventoryReport,
  generateInventoryReportHTML,
  InventoryItem,
} from "@/lib/inventory-report";

I18nManager.forceRTL(true);

function ReportsScreenInner() {
  const colors = useColors();
  const [reportType, setReportType] = useState<"daily" | "monthly" | "custom">(
    "daily",
  );
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [customStartDate, setCustomStartDate] = useState(
    new Date(new Date().setDate(new Date().getDate() - 7)),
  );
  const [customEndDate, setCustomEndDate] = useState(new Date());
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  const vehiclesQuery = trpc.vehicles.list.useQuery();
  const partsQuery = trpc.parts.list.useQuery();
  const operationsQuery = trpc.operations.list.useQuery();
  const lowStockQuery = trpc.parts.getLowStock.useQuery();

  const handleDateChange = (days: number) => {
    const newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + days);
    setSelectedDate(newDate);
  };

  const handleCustomDateChange = (startDays: number, endDays: number) => {
    const newStart = new Date(customStartDate);
    const newEnd = new Date(customEndDate);
    newStart.setDate(newStart.getDate() + startDays);
    newEnd.setDate(newEnd.getDate() + endDays);
    setCustomStartDate(newStart);
    setCustomEndDate(newEnd);
  };

  const getMonthName = (date: Date) => {
    const months = [
      "يناير",
      "فبراير",
      "مارس",
      "أبريل",
      "مايو",
      "يونيو",
      "يوليو",
      "أغسطس",
      "سبتمبر",
      "أكتوبر",
      "نوفمبر",
      "ديسمبر",
    ];
    return months[date.getMonth()];
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString("ar-SA", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const handlePrintMonthlyReport = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      // Convert parts data to InventoryItem format
      const inventoryItems: InventoryItem[] = (partsQuery.data || []).map(
        (part: any) => ({
          id: part.id,
          name: part.name,
          sku: part.sku,
          quantity: part.quantity,
          unit: part.unit,
          unitPrice: part.unitPrice || 0,
          totalValue: (part.quantity || 0) * (part.unitPrice || 0),
          status:
            part.quantity === 0
              ? "out_of_stock"
              : part.quantity <= (part.minThreshold || 5)
                ? "low_stock"
                : "in_stock",
          lastUpdated: new Date(part.updatedAt || new Date()),
        }),
      );

      // Generate report
      const report = generateMonthlyInventoryReport(
        inventoryItems,
        selectedDate,
      );
      const htmlContent = generateInventoryReportHTML(report);

      // Print or share
      await Print.printAsync({
        html: htmlContent,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error("Error printing report:", error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("خطأ", "حدث خطأ أثناء طباعة التقرير");
    }
  };

  const StatBox = ({
    label,
    value,
    icon,
    color,
  }: {
    label: string;
    value: number | string;
    icon: string;
    color: string;
  }) => (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: 12,
        padding: 16,
        marginHorizontal: 8,
        marginVertical: 8,
        flex: 1,
        borderLeftWidth: 4,
        borderLeftColor: color,
      }}
    >
      <Text style={{ fontSize: 24, marginBottom: 8 }}>{icon}</Text>
      <Text
        style={{
          fontSize: 20,
          fontWeight: "700",
          color: colors.foreground,
          marginBottom: 4,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          fontSize: 12,
          color: colors.muted,
        }}
      >
        {label}
      </Text>
    </View>
  );

  const ChartBar = ({
    label,
    value,
    maxValue,
    color,
  }: {
    label: string;
    value: number;
    maxValue: number;
    color: string;
  }) => {
    const percentage = maxValue > 0 ? (value / maxValue) * 100 : 0;

    return (
      <View
        style={{
          marginVertical: 8,
          paddingHorizontal: 16,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            marginBottom: 4,
          }}
        >
          <Text
            style={{
              fontSize: 12,
              color: colors.foreground,
              fontWeight: "600",
            }}
          >
            {label}
          </Text>
          <Text
            style={{
              fontSize: 12,
              color: colors.muted,
              fontWeight: "600",
            }}
          >
            {value}
          </Text>
        </View>
        <View
          style={{
            backgroundColor: colors.border,
            borderRadius: 4,
            height: 8,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              backgroundColor: color,
              height: "100%",
              width: `${percentage}%`,
            }}
          />
        </View>
      </View>
    );
  };

  const additionCount =
    operationsQuery.data?.filter((o: any) => o.operationType === "addition")
      .length || 0;
  const consumptionCount =
    operationsQuery.data?.filter((o: any) => o.operationType === "consumption")
      .length || 0;
  const approvedCount =
    operationsQuery.data?.filter((o: any) => o.status === "approved").length ||
    0;
  const pendingCount =
    operationsQuery.data?.filter((o: any) => o.status === "pending").length ||
    0;
  const rejectedCount =
    operationsQuery.data?.filter((o: any) => o.status === "rejected").length ||
    0;

  const maxOperations = Math.max(
    additionCount,
    consumptionCount,
    approvedCount,
    pendingCount,
    rejectedCount,
    1,
  );

  return (
    <ScreenContainer className="bg-background">
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View
          style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 }}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <Text
              style={{
                fontSize: 24,
                fontWeight: "700",
                color: colors.foreground,
              }}
            >
              التقارير والتحليلات
            </Text>
            {reportType === "monthly" && (
              <Pressable
                onPress={handlePrintMonthlyReport}
                style={({ pressed }) => [
                  {
                    backgroundColor: colors.primary,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 6,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text
                  style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}
                >
                  🖨️ طباعة
                </Text>
              </Pressable>
            )}
          </View>

          {/* Report Type Selector */}
          <View
            style={{
              flexDirection: "row",
              gap: 8,
              marginBottom: 16,
            }}
          >
            <Pressable
              onPress={() => {
                setReportType("daily");
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
              style={({ pressed }) => [
                {
                  flex: 1,
                  backgroundColor:
                    reportType === "daily" ? colors.primary : colors.surface,
                  paddingVertical: 10,
                  borderRadius: 8,
                  alignItems: "center",
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text
                style={{
                  color: reportType === "daily" ? "#ffffff" : colors.foreground,
                  fontSize: 12,
                  fontWeight: "600",
                }}
              >
                تقرير يومي
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setReportType("monthly");
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
              style={({ pressed }) => [
                {
                  flex: 1,
                  backgroundColor:
                    reportType === "monthly" ? colors.primary : colors.surface,
                  paddingVertical: 10,
                  borderRadius: 8,
                  alignItems: "center",
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text
                style={{
                  color:
                    reportType === "monthly" ? "#ffffff" : colors.foreground,
                  fontSize: 12,
                  fontWeight: "600",
                }}
              >
                شهري
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setReportType("custom");
                setShowCustomPicker(true);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
              style={({ pressed }) => [
                {
                  flex: 1,
                  backgroundColor:
                    reportType === "custom" ? colors.primary : colors.surface,
                  paddingVertical: 10,
                  borderRadius: 8,
                  alignItems: "center",
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text
                style={{
                  color:
                    reportType === "custom" ? "#ffffff" : colors.foreground,
                  fontSize: 12,
                  fontWeight: "600",
                }}
              >
                مخصص
              </Text>
            </Pressable>
          </View>

          {/* Date Navigation */}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              backgroundColor: colors.surface,
              borderRadius: 8,
              paddingHorizontal: 12,
              paddingVertical: 10,
              marginBottom: 16,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Pressable
              onPress={() => handleDateChange(-1)}
              style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={{ fontSize: 18 }}>◀️</Text>
            </Pressable>
            <Text
              style={{
                fontSize: 14,
                fontWeight: "600",
                color: colors.foreground,
              }}
            >
              {reportType === "daily"
                ? selectedDate.toLocaleDateString("ar-SA")
                : `${getMonthName(selectedDate)} ${selectedDate.getFullYear()}`}
            </Text>
            <Pressable
              onPress={() => handleDateChange(1)}
              style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={{ fontSize: 18 }}>▶️</Text>
            </Pressable>
          </View>

          {/* Print Info Banner */}
          {reportType === "monthly" && (
            <View
              style={{
                backgroundColor: colors.primary + "20",
                borderLeftWidth: 4,
                borderLeftColor: colors.primary,
                marginBottom: 16,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 6,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  color: colors.primary,
                  fontWeight: "500",
                }}
              >
                💡 يمكنك طباعة تقرير الجرد الشهري بصيغة PDF باستخدام زر الطباعة
                أعلاه
              </Text>
            </View>
          )}
        </View>

        {/* Overview Statistics */}
        <View style={{ paddingHorizontal: 8, marginBottom: 16 }}>
          <Text
            style={{
              fontSize: 16,
              fontWeight: "600",
              color: colors.foreground,
              marginHorizontal: 8,
              marginBottom: 8,
            }}
          >
            نظرة عامة
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <StatBox
              label="إجمالي المركبات"
              value={vehiclesQuery.data?.length || 0}
              icon="🚗"
              color={colors.primary}
            />
            <StatBox
              label="إجمالي القطع"
              value={partsQuery.data?.length || 0}
              icon="🔧"
              color={colors.success}
            />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <StatBox
              label="قطع بحد تنبيه"
              value={lowStockQuery.data?.length || 0}
              icon="⚠️"
              color={colors.warning}
            />
            <StatBox
              label="إجمالي العمليات"
              value={operationsQuery.data?.length || 0}
              icon="📋"
              color={colors.primary}
            />
          </View>
        </View>

        {/* Operations Analysis */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 12,
            marginHorizontal: 16,
            marginBottom: 16,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontWeight: "600",
              color: colors.foreground,
              marginBottom: 12,
            }}
          >
            تحليل العمليات
          </Text>

          <ChartBar
            label="عمليات إضافة"
            value={additionCount}
            maxValue={maxOperations}
            color={colors.success}
          />
          <ChartBar
            label="عمليات استهلاك"
            value={consumptionCount}
            maxValue={maxOperations}
            color={colors.error}
          />
        </View>

        {/* Approval Status Analysis */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 12,
            marginHorizontal: 16,
            marginBottom: 16,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontWeight: "600",
              color: colors.foreground,
              marginBottom: 12,
            }}
          >
            حالة الموافقات
          </Text>

          <ChartBar
            label="موافق عليها"
            value={approvedCount}
            maxValue={maxOperations}
            color={colors.success}
          />
          <ChartBar
            label="قيد الانتظار"
            value={pendingCount}
            maxValue={maxOperations}
            color={colors.warning}
          />
          <ChartBar
            label="مرفوضة"
            value={rejectedCount}
            maxValue={maxOperations}
            color={colors.error}
          />
        </View>

        {/* Key Metrics */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: 12,
            marginHorizontal: 16,
            marginBottom: 32,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontWeight: "600",
              color: colors.foreground,
              marginBottom: 12,
            }}
          >
            المؤشرات الرئيسية
          </Text>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginBottom: 12,
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              معدل الموافقة
            </Text>
            <Text
              style={{
                color: colors.foreground,
                fontSize: 12,
                fontWeight: "600",
              }}
            >
              {operationsQuery.data && operationsQuery.data.length > 0
                ? Math.round(
                    (approvedCount / operationsQuery.data.length) * 100,
                  )
                : 0}
              %
            </Text>
          </View>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginBottom: 12,
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              نسبة الرفض
            </Text>
            <Text
              style={{
                color: colors.foreground,
                fontSize: 12,
                fontWeight: "600",
              }}
            >
              {operationsQuery.data && operationsQuery.data.length > 0
                ? Math.round(
                    (rejectedCount / operationsQuery.data.length) * 100,
                  )
                : 0}
              %
            </Text>
          </View>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
            }}
          >
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              قطع بحد تنبيه
            </Text>
            <Text
              style={{
                color: colors.foreground,
                fontSize: 12,
                fontWeight: "600",
              }}
            >
              {lowStockQuery.data?.length || 0} قطعة
            </Text>
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

export default function ReportsScreen() {
  return (
    <RouteGuard>
      <ReportsScreenInner />
    </RouteGuard>
  );
}
