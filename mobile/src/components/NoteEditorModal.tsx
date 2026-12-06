import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { sourceImageDataUri, type TaskSourceOrigin } from '@/data/task-sources';
import { colors, radius, shadow } from '@/theme';

const ACCENT = colors.primary;
/** 备注最大长度,与卡片上的备注限制保持一致 */
export const NOTE_MAX_LENGTH = 100;
/** 文字页与来源页统一的内容高度,切换时弹窗不会一大一小 */
const PANEL_HEIGHT = 420;

type EditorTab = 'note' | 'source';

interface Props {
  visible: boolean;
  value: string;
  /** 来源图片(压缩后的 data URI) */
  images: string[];
  /** 来源类型:图片导入 / 手动添加 */
  origin?: TaskSourceOrigin;
  onClose: () => void;
  onSave: (note: string, images: string[]) => void;
}

/**
 * 备注编辑弹窗:点「备注」旁的文档图标打开。
 * 标题右边是「文字 / 来源」左右切换:
 * 文字页编辑备注,来源页横向滑动查看、移除和添加任务来源图片。
 */
export function NoteEditorModal({
  visible,
  value,
  images,
  origin = 'manual',
  onClose,
  onSave,
}: Props) {
  const { width: windowWidth } = useWindowDimensions();
  // 字体与字号保持原样,只把弹窗排版加宽;小屏时留出左右边距
  const cardWidth = Math.min(400, Math.max(280, windowWidth - 48));
  const contentWidth = Math.max(220, cardWidth - 40);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [draft, setDraft] = useState(value);
  const [draftImages, setDraftImages] = useState(images);
  const [prevImages, setPrevImages] = useState(images);
  const [imageIndex, setImageIndex] = useState(0);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [tab, setTab] = useState<EditorTab>('note');
  // 点击来源图后全屏查看的图片下标;null 表示未打开
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  // 来源分页的实际尺寸:宽度用于分页对齐,高度用于每页图片铺满
  const [pagerSize, setPagerSize] = useState(() => ({
    width: contentWidth,
    height: 180,
  }));
  const pagerRef = useRef<ScrollViewInstance | null>(null);

  // 打开弹窗时带入当前备注与来源,并回到文字页(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setDraft(value);
      setDraftImages(images);
      setPrevImages(images);
      setImageIndex(0);
      setAdding(false);
      setAddError('');
      setTab('note');
      setPreviewIndex(null);
    } else {
      setPreviewIndex(null);
    }
  }

  // 弹窗打开期间来源被异步补上(如图片刚压缩完)时同步到草稿
  const imagesChanged =
    images.length !== prevImages.length ||
    images.some((uri, index) => uri !== prevImages[index]);
  if (visible && imagesChanged) {
    setPrevImages(images);
    setDraftImages(images);
    setImageIndex((index) => Math.min(index, Math.max(images.length - 1, 0)));
  }

  const save = () => {
    onSave(draft, draftImages);
    onClose();
  };

  /** 滚到指定来源图;等一帧让新增/删除后的内容先渲染 */
  const scrollToImage = (index: number) => {
    setTimeout(() => {
      pagerRef.current?.scrollTo({
        x: index * pagerSize.width,
        animated: false,
      });
    }, 0);
  };

  /** 从相册选择图片,压缩后追加到来源列表 */
  const addImages = async () => {
    if (adding) return;
    setAddError('');
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsMultipleSelection: true,
      selectionLimit: 0,
    });
    if (picked.canceled || picked.assets.length === 0) return;
    setAdding(true);
    try {
      const appended: string[] = [];
      for (const asset of picked.assets) {
        const dataUri = await sourceImageDataUri(asset.uri);
        if (dataUri) appended.push(dataUri);
      }
      if (appended.length === 0) {
        setAddError('图片读取失败,请换一张试试');
        return;
      }
      const startIndex = draftImages.length;
      setDraftImages([...draftImages, ...appended]);
      setImageIndex(startIndex);
      scrollToImage(startIndex);
    } finally {
      setAdding(false);
    }
  };

  /** 移除当前查看的来源图片 */
  const removeCurrent = () => {
    const next = draftImages.filter((_, index) => index !== imageIndex);
    const nextIndex = Math.min(imageIndex, Math.max(next.length - 1, 0));
    setDraftImages(next);
    setImageIndex(nextIndex);
    scrollToImage(nextIndex);
  };

  /** 切到来源页时从第一张开始;横向滑动由分页容器自身处理 */
  const openSourceTab = () => {
    setTab('source');
    setImageIndex(0);
    scrollToImage(0);
  };

  // 全屏预览当前点开的来源图
  const previewUri = previewIndex !== null ? draftImages[previewIndex] : undefined;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        // 大图预览打开时,返回键先关预览
        if (previewIndex !== null) setPreviewIndex(null);
        else onClose();
      }}
    >
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          {/* 遮罩是卡片的兄弟层,拖动输入框选择文字时不会误触关闭 */}
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View style={[styles.card, { width: cardWidth }]}>
            <View style={styles.header}>
              <Text style={styles.title}>备注</Text>
              <View style={styles.tabs} accessibilityRole="tablist">
                <Pressable
                  onPress={() => setTab('note')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === 'note' }}
                  style={[styles.tab, tab === 'note' && styles.tabActive]}
                >
                  <Text style={[styles.tabText, tab === 'note' && styles.tabTextActive]}>
                    文字
                  </Text>
                </Pressable>
                <Pressable
                  onPress={openSourceTab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === 'source' }}
                  style={[styles.tab, tab === 'source' && styles.tabActive]}
                >
                  <Text style={[styles.tabText, tab === 'source' && styles.tabTextActive]}>
                    来源
                  </Text>
                </Pressable>
              </View>
            </View>

            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {tab === 'note' ? (
                <View style={styles.notePanel}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    style={styles.input}
                    placeholder="添加备注(可选)"
                    placeholderTextColor="#9CA3AF"
                    maxLength={NOTE_MAX_LENGTH}
                    multiline
                    textAlignVertical="top"
                    autoFocus
                  />
                  <Text style={styles.counter}>
                    {draft.length} / {NOTE_MAX_LENGTH}
                  </Text>
                </View>
              ) : (
                <View style={styles.sourceTab}>
                  <View style={styles.sourceHeader}>
                    <Text style={styles.sourceLabel}>来源图片</Text>
                    {draftImages.length > 0 ? (
                      <Text style={styles.sourceOrigin}>
                        {origin === 'import' ? '图片导入' : '手动添加'}
                      </Text>
                    ) : null}
                  </View>

                  {draftImages.length > 0 ? (
                    <View style={styles.sourcePagerFrame}>
                      <ScrollView
                        ref={pagerRef}
                        horizontal
                        pagingEnabled
                        snapToInterval={pagerSize.width}
                        decelerationRate="fast"
                        disableIntervalMomentum
                        showsHorizontalScrollIndicator={false}
                        showsVerticalScrollIndicator={false}
                        persistentScrollbar={false}
                        scrollEventThrottle={16}
                        accessibilityLabel="来源图片"
                        onLayout={(event) => {
                          const { width, height } = event.nativeEvent.layout;
                          if (
                            width > 0 &&
                            height > 0 &&
                            (Math.abs(width - pagerSize.width) > 0.5 ||
                              Math.abs(height - pagerSize.height) > 0.5)
                          ) {
                            setPagerSize({ width, height });
                          }
                        }}
                        onScroll={(event) => {
                          if (pagerSize.width <= 0) return;
                          const nextIndex = Math.round(
                            event.nativeEvent.contentOffset.x / pagerSize.width,
                          );
                          setImageIndex((current) => {
                            const clamped = Math.min(
                              Math.max(nextIndex, 0),
                              Math.max(draftImages.length - 1, 0),
                            );
                            return clamped === current ? current : clamped;
                          });
                        }}
                        style={styles.sourcePager}
                      >
                        {draftImages.map((uri, index) => (
                          <Pressable
                            key={`${index}-${uri.slice(0, 32)}`}
                            onPress={() => setPreviewIndex(index)}
                            accessibilityRole="button"
                            accessibilityLabel={`查看第 ${index + 1} 张来源图片`}
                            style={{ width: pagerSize.width, height: pagerSize.height }}
                          >
                            <Image
                              source={{ uri }}
                              style={styles.sourceImage}
                              resizeMode="contain"
                            />
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  ) : (
                    <View style={styles.sourceEmptyWrap}>
                      <Ionicons name="images-outline" size={26} color={colors.textMuted} />
                      <Text style={styles.sourceEmptyTitle}>没有</Text>
                      <Text style={styles.sourceEmptyHint}>
                        图片导入的任务会自动保留原图,也可以手动添加
                      </Text>
                    </View>
                  )}

                  {/* 页码行始终占位:有无图片时图片框高度一致;空状态不显示横线 */}
                  <View style={styles.sourceMeta}>
                    {draftImages.length > 0 ? (
                      <>
                        <Text style={styles.sourceCounter}>
                          {imageIndex + 1} / {draftImages.length}
                        </Text>
                        <Pressable
                          onPress={removeCurrent}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="移除当前来源图片"
                        >
                          <Text style={styles.sourceRemove}>移除这张</Text>
                        </Pressable>
                      </>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={addImages}
                    disabled={adding}
                    accessibilityRole="button"
                    accessibilityLabel="添加来源图片"
                    style={({ pressed }) => [
                      styles.addSourceButton,
                      pressed && !adding && styles.pressed,
                    ]}
                  >
                    {adding ? (
                      <ActivityIndicator size="small" color={ACCENT} />
                    ) : (
                      <Ionicons name="image-outline" size={17} color={ACCENT} />
                    )}
                    <Text style={styles.addSourceText}>
                      {adding
                        ? '处理中…'
                        : draftImages.length > 0
                          ? '再加一张'
                          : '添加图片'}
                    </Text>
                  </Pressable>
                  {addError ? <Text style={styles.sourceError}>{addError}</Text> : null}
                </View>
              )}

              <View style={styles.actions}>
                <Pressable style={[styles.button, styles.cancelButton]} onPress={onClose}>
                  <Text style={styles.cancelText}>取消</Text>
                </Pressable>
                <Pressable style={[styles.button, styles.confirmButton]} onPress={save}>
                  <Text style={styles.confirmText}>保存</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>

          {/* 全屏大图:叠在备注弹窗上方,避免再嵌套一层 Modal */}
          {previewUri ? (
            <Pressable
              style={styles.previewBackdrop}
              onPress={() => setPreviewIndex(null)}
              accessibilityRole="button"
              accessibilityLabel="关闭图片预览"
            >
              <Image
                source={{ uri: previewUri }}
                style={styles.previewImage}
                resizeMode="contain"
                pointerEvents="none"
              />
              <View style={styles.previewClose} pointerEvents="none">
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </View>
              <View style={styles.previewCounter} pointerEvents="none">
                <Text style={styles.previewCounterText}>
                  {previewIndex !== null ? `${previewIndex + 1} / ${draftImages.length}` : ''}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    maxHeight: '92%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#D1D5DB',
    paddingVertical: 20,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  /** 标题右侧的「文字 / 来源」左右切换 */
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  tab: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    paddingBottom: 2,
  },
  /** 文字页:输入框随统一高度伸展,切换来源页时弹窗尺寸不变 */
  notePanel: {
    height: PANEL_HEIGHT,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    lineHeight: 22,
    color: '#1F2937',
    // 去掉浏览器/系统聚焦时自带的黑框,只保留输入框本身的浅灰边
    outlineStyle: 'solid',
    outlineWidth: 0,
    outlineColor: 'transparent',
  },
  counter: {
    fontSize: 11,
    color: '#9CA3AF',
    textAlign: 'right',
    marginTop: 6,
  },
  /** 来源页:与文字页同高;图片区占剩余空间 */
  sourceTab: {
    height: PANEL_HEIGHT,
    gap: 8,
  },
  sourceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 18,
  },
  sourceLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  sourceOrigin: {
    fontSize: 11,
    color: colors.textMuted,
  },
  /** 圆角裁切放在外层 View,避免 ScrollView 自己裁剪时在右下角留下黑线 */
  sourcePagerFrame: {
    flex: 1,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  sourcePager: {
    flex: 1,
  },
  sourceImage: {
    width: '100%',
    height: '100%',
  },
  sourceMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 18,
  },
  sourceCounter: {
    fontSize: 11,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  sourceRemove: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.danger,
  },
  sourceEmptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  sourceEmptyTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  sourceEmptyHint: {
    maxWidth: 220,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    color: colors.textMuted,
  },
  addSourceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  addSourceText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  sourceError: {
    fontSize: 12,
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  button: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: '#F3F4F6',
  },
  confirmButton: {
    backgroundColor: ACCENT,
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#374151',
  },
  confirmText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.65,
  },
  /** 来源图全屏预览:覆盖整个备注弹窗 */
  previewBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewClose: {
    position: 'absolute',
    top: 52,
    right: 20,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCounter: {
    position: 'absolute',
    bottom: 36,
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCounterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
});
