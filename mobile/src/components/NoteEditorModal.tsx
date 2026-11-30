import { useState } from 'react';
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
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { sourceImageDataUri, type TaskSourceOrigin } from '@/data/task-sources';
import { colors, radius } from '@/theme';

const ACCENT = colors.primary;
/** 备注最大长度,与卡片上的备注限制保持一致 */
export const NOTE_MAX_LENGTH = 100;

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
 * 上半部分编辑备注,下半部分展示任务来源图片:
 * 有图可左右翻看、移除或继续添加;没有图显示「没有」。
 */
export function NoteEditorModal({
  visible,
  value,
  images,
  origin = 'manual',
  onClose,
  onSave,
}: Props) {
  const [prevVisible, setPrevVisible] = useState(visible);
  const [draft, setDraft] = useState(value);
  const [draftImages, setDraftImages] = useState(images);
  const [prevImages, setPrevImages] = useState(images);
  const [imageIndex, setImageIndex] = useState(0);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  // 打开弹窗时带入当前备注与来源(渲染期间派生,避免 effect 内 setState)
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setDraft(value);
      setDraftImages(images);
      setPrevImages(images);
      setImageIndex(0);
      setAdding(false);
      setAddError('');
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
    } finally {
      setAdding(false);
    }
  };

  /** 移除当前查看的来源图片 */
  const removeCurrent = () => {
    const next = draftImages.filter((_, index) => index !== imageIndex);
    setDraftImages(next);
    setImageIndex(Math.min(imageIndex, Math.max(next.length - 1, 0)));
  };

  const currentImage = draftImages[Math.min(imageIndex, draftImages.length - 1)];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <View style={styles.backdrop}>
          {/* 遮罩是卡片的兄弟层,拖动输入框选择文字时不会误触关闭 */}
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View style={styles.card}>
            <Text style={styles.title}>备注</Text>

            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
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

              <View style={styles.sourceSection}>
                <View style={styles.sourceHeader}>
                  <Text style={styles.sourceLabel}>来源</Text>
                  {draftImages.length > 0 ? (
                    <Text style={styles.sourceOrigin}>
                      {origin === 'import' ? '图片导入' : '手动添加'}
                    </Text>
                  ) : null}
                </View>

                {draftImages.length > 0 && currentImage ? (
                  <>
                    <View style={styles.sourceViewer}>
                      <Pressable
                        onPress={() => setImageIndex((index) => Math.max(0, index - 1))}
                        disabled={imageIndex <= 0}
                        hitSlop={4}
                        accessibilityRole="button"
                        accessibilityLabel="上一张来源图片"
                        style={({ pressed }) => [
                          styles.pageButton,
                          imageIndex <= 0 && styles.pageButtonDisabled,
                          pressed && imageIndex > 0 && styles.pressed,
                        ]}
                      >
                        <Ionicons
                          name="chevron-back"
                          size={18}
                          color={imageIndex <= 0 ? colors.borderStrong : colors.textSecondary}
                        />
                      </Pressable>
                      <Image
                        source={{ uri: currentImage }}
                        style={styles.sourceImage}
                        resizeMode="contain"
                      />
                      <Pressable
                        onPress={() =>
                          setImageIndex((index) =>
                            Math.min(draftImages.length - 1, index + 1),
                          )
                        }
                        disabled={imageIndex >= draftImages.length - 1}
                        hitSlop={4}
                        accessibilityRole="button"
                        accessibilityLabel="下一张来源图片"
                        style={({ pressed }) => [
                          styles.pageButton,
                          imageIndex >= draftImages.length - 1 && styles.pageButtonDisabled,
                          pressed && imageIndex < draftImages.length - 1 && styles.pressed,
                        ]}
                      >
                        <Ionicons
                          name="chevron-forward"
                          size={18}
                          color={
                            imageIndex >= draftImages.length - 1
                              ? colors.borderStrong
                              : colors.textSecondary
                          }
                        />
                      </Pressable>
                    </View>
                    <View style={styles.sourceMeta}>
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
                    </View>
                  </>
                ) : (
                  <Text style={styles.sourceEmpty}>没有</Text>
                )}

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
                    <Ionicons name="image-outline" size={16} color={ACCENT} />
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
    width: 320,
    maxHeight: '92%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#D1D5DB',
    paddingVertical: 20,
    paddingHorizontal: 20,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    textAlign: 'center',
    marginBottom: 12,
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    paddingBottom: 2,
  },
  input: {
    height: 150,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    lineHeight: 22,
    color: '#1F2937',
  },
  counter: {
    fontSize: 11,
    color: '#9CA3AF',
    textAlign: 'right',
    marginTop: 6,
  },
  sourceSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  sourceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  sourceViewer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  pageButton: {
    width: 28,
    height: 140,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageButtonDisabled: {
    opacity: 0.45,
  },
  sourceImage: {
    flex: 1,
    height: 140,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  sourceMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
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
  sourceEmpty: {
    fontSize: 13,
    color: colors.textMuted,
    paddingVertical: 12,
  },
  addSourceButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    marginTop: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
  },
  addSourceText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  sourceError: {
    fontSize: 12,
    color: colors.danger,
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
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
});
