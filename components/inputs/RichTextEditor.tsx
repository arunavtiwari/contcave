"use client";

import { $generateHtmlFromNodes, $generateNodesFromDOM } from "@lexical/html";
import { $isListNode, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, ListItemNode, ListNode, REMOVE_LIST_COMMAND } from "@lexical/list";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { mergeRegister } from "@lexical/utils";
import DOMPurify from "isomorphic-dompurify";
import {
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  EditorState,
  FORMAT_TEXT_COMMAND,
  type LexicalCommand,
  type LexicalEditor,
  REDO_COMMAND,
  SELECTION_CHANGE_COMMAND,
  UNDO_COMMAND,
} from "lexical";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import {
  FaArrowRotateLeft,
  FaArrowRotateRight,
  FaBold,
  FaItalic,
  FaListOl,
  FaListUl,
  FaUnderline
} from "react-icons/fa6";

import FormField from "@/components/ui/FormField";
import Tooltip from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";

const theme = {
  paragraph: "mb-2",
  list: {
    ul: "list-disc ml-5 mb-2",
    ol: "list-decimal ml-5 mb-2",
  },
  text: {
    bold: "font-bold",
    italic: "italic",
    underline: "underline",
  }
};

const editorConfig = {
  namespace: "contcave-editor",
  theme,
  nodes: [ListNode, ListItemNode],
  onError(error: Error) {
    throw error;
  },
};

interface ToolbarButtonProps {
  onClick: () => void;
  active?: boolean;
  label: string;
  children: React.ReactNode;
  disabled?: boolean;
  className?: string;
  size?: "md" | "sm";
}

const ToolbarButton = ({
  onClick,
  active,
  label,
  children,
  disabled,
  className,
  size = "md"
}: ToolbarButtonProps) => (
  <Tooltip content={label}>
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "rounded-lg transition-all duration-200 flex items-center justify-center shrink-0",
        size === "md" ? "p-2" : "p-1 w-8 h-8 text-center",
        active
          ? "bg-foreground text-background  scale-105"
          : "hover:bg-foreground/5 text-foreground/70 hover:text-foreground",
        disabled && "opacity-20 pointer-events-none",
        className
      )}
    >
      {children}
    </button>
  </Tooltip>
);

function ToolbarPlugin() {
  const [editor] = useLexicalComposerContext();
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);
  const [isBulletList, setIsBulletList] = useState(false);
  const [isNumberedList, setIsNumberedList] = useState(false);

  const updateToolbar = useCallback(() => {
    const selection = $getSelection();
    if ($isRangeSelection(selection)) {
      setIsBold(selection.hasFormat("bold"));
      setIsItalic(selection.hasFormat("italic"));
      setIsUnderline(selection.hasFormat("underline"));

      const anchorNode = selection.anchor.getNode();
      const element = anchorNode.getKey() === "root" ? anchorNode : anchorNode.getTopLevelElementOrThrow();

      if ($isListNode(element)) {
        const listType = element.getListType();
        setIsBulletList(listType === "bullet");
        setIsNumberedList(listType === "number");
      } else {
        setIsBulletList(false);
        setIsNumberedList(false);
      }
    }
  }, []);

  useEffect(() => {
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          updateToolbar();
        });
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        () => {
          updateToolbar();
          return false;
        },
        1
      )
    );
  }, [editor, updateToolbar]);

  const onFormat = <T,>(command: LexicalCommand<T>, payload: T) => {
    editor.dispatchCommand(command, payload);
  };

  const toggleBulletList = () => {
    if (isBulletList) {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
    } else {
      editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
    }
  };

  const toggleOrderedList = () => {
    if (isNumberedList) {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
    } else {
      editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
    }
  };

  return (
    <div className="flex items-center gap-1.5 p-2 border-b border-border/40 sticky top-0 z-20 rounded-t-2xl glass text-foreground">
      <ToolbarButton
        onClick={() => onFormat(FORMAT_TEXT_COMMAND, "bold")}
        active={isBold}
        label="Bold"
      >
        <FaBold size={12} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => onFormat(FORMAT_TEXT_COMMAND, "italic")}
        active={isItalic}
        label="Italic"
      >
        <FaItalic size={12} />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => onFormat(FORMAT_TEXT_COMMAND, "underline")}
        active={isUnderline}
        label="Underline"
      >
        <FaUnderline size={12} />
      </ToolbarButton>

      <div className="w-px h-5 bg-border mx-1 opacity-50" />

      <ToolbarButton
        onClick={toggleBulletList}
        active={isBulletList}
        label="Bullet list"
      >
        <FaListUl size={12} />
      </ToolbarButton>
      <ToolbarButton
        onClick={toggleOrderedList}
        active={isNumberedList}
        label="Numbered list"
      >
        <FaListOl size={12} />
      </ToolbarButton>

      <div className="flex-1" />

      <div className="flex items-center gap-1">
        <ToolbarButton
          onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
          label="Undo"
          size="sm"
          className="text-foreground/50"
        >
          <FaArrowRotateLeft size={12} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
          label="Redo"
          size="sm"
          className="text-foreground/50"
        >
          <FaArrowRotateRight size={12} />
        </ToolbarButton>
      </div>
    </div>
  );
}

type LoadInitialValueProps = {
  value?: string;
  lastEmitted: RefObject<string | null>;
  onInitialized: () => void;
};

function LoadInitialValue({ value, lastEmitted, onInitialized }: LoadInitialValueProps) {
  const [editor] = useLexicalComposerContext();
  const isInitialized = useRef(false);

  useEffect(() => {
    if (!value) {
      onInitialized();
      return;
    }
    if (isInitialized.current) return;
    if (value === lastEmitted.current) {
      isInitialized.current = true;
      return;
    }

    isInitialized.current = true;

    editor.update(() => {
      const root = $getRoot();
      root.clear();

      const parser = new DOMParser();
      const dom = parser.parseFromString(value, "text/html");

      const nodes = $generateNodesFromDOM(editor, dom);

      nodes.forEach((node) => {
        if (node.getType() === "paragraph" || node.getType() === "list") {
          root.append(node);
        } else {
          const paragraph = $createParagraphNode();
          paragraph.append(node);
          root.append(paragraph);
        }
      });
      onInitialized();
    });
  }, [value, editor, lastEmitted, onInitialized]);

  return null;
}

interface Props {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  label?: string;
  description?: string;
  required?: boolean;
  error?: string;
  id?: string;
  variant?: "vertical" | "horizontal";
  align?: "center" | "start";
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder = "Write something amazing about your space",
  disabled = false,
  label,
  description,
  required,
  error,
  id = "rich-text-editor",
  variant = "vertical",
  align = "start",
}: Props) {
  const [hasInitialized, setHasInitialized] = useState(false);
  const isHydrating = useRef(Boolean(value));
  const lastEmitted = useRef<string | null>(null);
  const finishLoading = useCallback(() => {
    isHydrating.current = false;
    setHasInitialized(true);
  }, []);

  return (
    <FormField
      id={id}
      label={label}
      description={description}
      required={required}
      error={error}
      align={align}
      variant={variant}
    >
      <LexicalComposer initialConfig={editorConfig}>
        <div className={cn(
          "relative border rounded-2xl bg-background transition-all duration-300 overflow-hidden w-full",
          "border-border focus-within:border-foreground",
          error && "border-destructive focus-within:border-destructive"
        )}>
          <ToolbarPlugin />

          <div className="relative min-h-40">
            {(!hasInitialized) && value && (
              <div
                className="absolute inset-0 p-4 prose prose-sm max-w-none z-0 pointer-events-none opacity-40"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(value) }}
              />
            )}

            <RichTextPlugin
              contentEditable={
                <ContentEditable className={cn(
                  "min-h-40 p-4 outline-none text-base sm:text-sm font-normal relative z-10",
                  disabled && "pointer-events-none opacity-60",
                  !hasInitialized && "opacity-0"
                )}
                  aria-label={label || placeholder}
                  data-testid={id}
                />
              }
              placeholder={
                (!hasInitialized && value) ? null : (
                  <div className="pointer-events-none absolute top-4 left-4 text-muted-foreground text-base sm:text-sm z-10">
                    {(!hasInitialized && !value) ? "Loading editor..." : placeholder}
                  </div>
                )
              }
              ErrorBoundary={LexicalErrorBoundary}
            />
          </div>

          <ListPlugin />
          <HistoryPlugin />

          <OnChangePlugin
            onChange={(editorState: EditorState, editor: LexicalEditor) => {
              if (isHydrating.current) return;
              editorState.read(() => {
                const html = $generateHtmlFromNodes(editor);
                lastEmitted.current = html;
                onChange(html);
              });
            }}
          />

          <LoadInitialValue value={value} lastEmitted={lastEmitted} onInitialized={finishLoading} />
        </div>
      </LexicalComposer>
    </FormField>
  );
}
