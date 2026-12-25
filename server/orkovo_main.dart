// Starts a Flutter app the way it always starts, and lets Orkovo see and touch it: in the iPhone simulator, or in a
// window on a computer.
// Orkovo writes this file outside of the project. It only does something in a debug build.
// ignore_for_file: deprecated_member_use, invalid_use_of_protected_member, invalid_use_of_visible_for_testing_member
import 'dart:convert';
import 'dart:developer';
import 'dart:ui' as ui;

import 'package:flutter/gestures.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:ORKOVO_APP/main.dart' as app;

final _clock = Stopwatch()..start();
Offset _last = Offset.zero;

// A window that is covered counts as hidden, and Flutter then stops drawing. The app is tried from Orkovo, which may
// well be in front of it, so it goes on as a window that is only not the active one.
class _Binding extends WidgetsFlutterBinding {
  @override
  void handleAppLifecycleStateChanged(AppLifecycleState state) => super.handleAppLifecycleStateChanged(state == AppLifecycleState.hidden ? AppLifecycleState.inactive : state);
}

void main() {
  final binding = _Binding();
  binding.ensureSemantics();
  // Printed, so Orkovo reads each error in the log from the first screen on. Left alone, Flutter only hands it to a tool that is listening.
  FlutterError.onError = FlutterError.presentError = (error) => debugPrint('Exception caught by ${error.library}: ${error.exceptionAsString().replaceAll('\n', ' ')}');
  void on(String name, Future<Map<String, Object?>> Function(Map<String, String>) answer) =>
      registerExtension('ext.orkovo.$name', (_, values) async => ServiceExtensionResponse.result(jsonEncode(await answer(values))));

  on('look', (values) async {
    final view = binding.renderViews.first;
    final image = await (view.debugLayer! as OffsetLayer).toImage(view.paintBounds, pixelRatio: double.parse(values['width']!) / view.paintBounds.width);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    final size = [image.width, image.height];
    image.dispose();
    return {'png': base64Encode(data!.buffer.asUint8List()), 'size': size};
  });

  on('read', (_) async {
    final view = binding.renderViews.first;
    final size = view.flutterView.physicalSize;
    final out = <Map<String, Object?>>[];
    void walk(SemanticsNode node, Matrix4 from) {
      final here = node.transform == null ? from : from.multiplied(node.transform!);
      if (!node.isMergedIntoParent) {
        final data = node.getSemanticsData();
        bool has(SemanticsFlag flag) => data.hasFlag(flag);
        final box = MatrixUtils.transformRect(here, node.rect);
        if (!has(SemanticsFlag.isHidden)) {
          out.add({
            'name': [data.label, data.value, if (data.label.isEmpty && data.value.isEmpty) ...[data.tooltip, data.hint]].where((text) => text.isNotEmpty).join(': '),
            'can': data.hasAction(SemanticsAction.tap) || data.hasAction(SemanticsAction.longPress) || data.hasAction(SemanticsAction.increase) || has(SemanticsFlag.isTextField),
            'is': has(SemanticsFlag.isTextField) ? 'field' : has(SemanticsFlag.hasToggledState) || has(SemanticsFlag.hasCheckedState) ? 'switch' : 'button',
            'button': has(SemanticsFlag.isButton),
            'state': [
              if (has(SemanticsFlag.hasEnabledState) && !has(SemanticsFlag.isEnabled)) 'disabled',
              if (has(SemanticsFlag.isToggled) || has(SemanticsFlag.isChecked)) 'on',
              if (has(SemanticsFlag.isSelected)) 'chosen',
              if (has(SemanticsFlag.isObscured)) 'password',
            ],
            'box': [box.left / size.width, box.top / size.height, box.width / size.width, box.height / size.height],
          });
        }
      }
      node.debugListChildrenInOrder(DebugSemanticsDumpOrder.traversalOrder).forEach((child) => walk(child, here));
    }

    final root = view.owner?.semanticsOwner?.rootSemanticsNode;
    if (root != null) walk(root, Matrix4.identity());
    return {'parts': out};
  });

  on('touch', (values) async {
    final view = binding.renderViews.first.flutterView;
    final at = Offset(double.parse(values['x']!) * view.physicalSize.width, double.parse(values['y']!) * view.physicalSize.height) / view.devicePixelRatio;
    final time = _clock.elapsed;
    binding.handlePointerEvent(switch (values['phase']) {
      'down' => PointerDownEvent(viewId: view.viewId, pointer: 900, position: at, timeStamp: time),
      'move' => PointerMoveEvent(viewId: view.viewId, pointer: 900, position: at, delta: at - _last, timeStamp: time),
      _ => PointerUpEvent(viewId: view.viewId, pointer: 900, position: at, timeStamp: time),
    });
    _last = at;
    return {};
  });

  // Writes in the field that is chosen, the way the keyboard does. "all" puts the text in place of what is there.
  on('write', (values) async {
    EditableTextState? field;
    void find(Element element) => element is StatefulElement && element.state is EditableTextState ? field = element.state as EditableTextState : element.visitChildren(find);
    final chosen = FocusManager.instance.primaryFocus?.context;
    field = chosen?.findAncestorStateOfType<EditableTextState>();
    if (field == null && chosen != null) (chosen as Element).visitChildren(find);
    if (field == null) return {'field': false};
    final old = field!.textEditingValue.text;
    if (values['key'] == 'Enter') {
      field!.performAction(field!.widget.textInputAction ?? TextInputAction.done);
      return {'field': true};
    }
    final text = values['key'] == 'Backspace' ? old.characters.skipLast(1).toString() : (values['all'] == null ? old : '') + (values['text'] ?? '');
    field!.userUpdateTextEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)), SelectionChangedCause.keyboard);
    return {'field': true};
  });

  on('back', (_) async => {'done': await binding.handlePopRoute()});

  app.main();
}
