import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

class MenuBoardItem {
  const MenuBoardItem({
    required this.id,
    required this.name,
    required this.price,
    required this.categoryName,
    required this.imageUrl,
    required this.isPortraitImage,
  });

  final int id;
  final String name;
  final double price;
  final String categoryName;
  final String imageUrl;
  final bool isPortraitImage;
}

class _MenuCacheEntry {
  _MenuCacheEntry(this.items, this.fetchedAt);
  final List<MenuBoardItem> items;
  final DateTime fetchedAt;
}

List<MenuBoardItem> parseMenuBoardItems({
  required Object? catDecoded,
  required Object? itemDecoded,
  required String origin,
}) => _MenuBoardWidgetState.parseMenuItems(
  catDecoded: catDecoded,
  itemDecoded: itemDecoded,
  origin: origin,
);

class MenuBoardWidget extends StatefulWidget {
  const MenuBoardWidget({
    super.key,
    required this.apiBaseUrl,
    required this.title,
    required this.paused,
    required this.onItemChanged,
    this.transitionStyle = 'fade-scale',
    this.transitionDurationMs = 500,
    this.transitionBuilder,
  });

  final String apiBaseUrl;
  final String title;
  final bool paused;
  final ValueChanged<MenuBoardItem?> onItemChanged;
  final String transitionStyle;
  final int transitionDurationMs;
  final AnimatedSwitcherTransitionBuilder? transitionBuilder;

  @override
  State<MenuBoardWidget> createState() => _MenuBoardWidgetState();
}

class _MenuBoardWidgetState extends State<MenuBoardWidget> {
  static final Map<String, _MenuCacheEntry> _cache = {};
  static const _cacheTtl = Duration(minutes: 5);
  static const _slideInterval = Duration(seconds: 6);

  List<MenuBoardItem> _items = const [];
  bool _loading = true;
  String? _error;
  int _itemIndex = 0;
  int? _skippedIndex;
  bool _advancing = false;
  Timer? _slideTimer;

  @override
  void initState() {
    super.initState();
    _loadMenu();
    _startCycling();
  }

  @override
  void didUpdateWidget(covariant MenuBoardWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.paused != widget.paused) {
      if (widget.paused) {
        _slideTimer?.cancel();
      } else {
        _startCycling();
      }
    }
  }

  void _startCycling() {
    _slideTimer?.cancel();
    if (widget.paused) return;
    _slideTimer = Timer.periodic(_slideInterval, (_) {
      unawaited(_advanceToNext());
    });
  }

  Future<void> _advanceToNext() async {
    if (!mounted || _items.length <= 1 || _advancing) return;
    _advancing = true;
    try {
      final items = _items;
      final nextIndex = ((_skippedIndex ?? _itemIndex) + 1) % items.length;
      final nextItem = items[nextIndex];
      if (nextItem.imageUrl.isNotEmpty) {
        try {
          await precacheImage(
            NetworkImage(nextItem.imageUrl),
            context,
          ).timeout(const Duration(seconds: 8));
        } catch (_) {
          // If network fails, skip to the following item on next tick instead of flashing black.
          if (mounted && identical(items, _items) && !widget.paused) {
            _skippedIndex = nextIndex;
          }
          return;
        }
      }
      if (!mounted || widget.paused || !identical(items, _items)) return;
      setState(() {
        _itemIndex = nextIndex;
        _skippedIndex = null;
      });
      _publishItem();
      _precacheNext();
    } finally {
      _advancing = false;
    }
  }

  void _publishItem() {
    widget.onItemChanged(_items.isEmpty ? null : _items[_itemIndex]);
  }

  void _precacheNext() {
    if (!mounted || _items.length <= 1) return;
    final nextItem = _items[(_itemIndex + 1) % _items.length];
    if (nextItem.imageUrl.isNotEmpty) {
      unawaited(
        precacheImage(
          NetworkImage(nextItem.imageUrl),
          context,
        ).catchError((_) {}),
      );
    }
  }

  Future<void> _loadMenu() async {
    final base = widget.apiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    final cached = _cache[base];
    if (cached != null) {
      setState(() {
        _items = cached.items;
        _loading = false;
        _error = null;
      });
      _publishItem();
      if (DateTime.now().difference(cached.fetchedAt) < _cacheTtl) {
        return;
      }
    } else {
      setState(() {
        _loading = true;
        _error = null;
      });
    }

    try {
      final baseUri = Uri.parse(base);
      final origin = baseUri.origin;
      final results = await Future.wait([
        http
            .get(Uri.parse('$base/categories'))
            .timeout(const Duration(seconds: 10)),
        http
            .get(Uri.parse('$base/menu-items'))
            .timeout(const Duration(seconds: 10)),
      ]);
      if (results[0].statusCode != 200 || results[1].statusCode != 200) {
        throw Exception('HTTP ${results[1].statusCode}');
      }

      final catDecoded = jsonDecode(results[0].body);
      final itemDecoded = jsonDecode(results[1].body);
      final parsed = parseMenuItems(
        catDecoded: catDecoded,
        itemDecoded: itemDecoded,
        origin: origin,
      );

      _cache[base] = _MenuCacheEntry(parsed, DateTime.now());
      if (parsed.isNotEmpty && parsed.first.imageUrl.isNotEmpty && mounted) {
        try {
          await precacheImage(
            NetworkImage(parsed.first.imageUrl),
            context,
          ).timeout(const Duration(seconds: 8));
        } catch (_) {}
      }
      if (!mounted) return;
      setState(() {
        _items = parsed;
        _skippedIndex = null;
        _loading = false;
        _error = null;
        if (_itemIndex >= parsed.length) _itemIndex = 0;
      });
      _publishItem();
      _precacheNext();
    } catch (e) {
      if (!mounted) return;
      if (_items.isEmpty) {
        setState(() {
          _loading = false;
          _error = 'Menu unavailable';
        });
      }
    }
  }

  static List<MenuBoardItem> parseMenuItems({
    required Object? catDecoded,
    required Object? itemDecoded,
    required String origin,
  }) {
    final catRows = _extractList(catDecoded);
    final itemRows = _extractList(itemDecoded);

    final categoryNames = <int, String>{};
    for (final row in catRows) {
      final id = (row['id'] as num?)?.toInt();
      final name = row['name']?.toString().trim() ?? '';
      if (id != null && name.isNotEmpty) {
        categoryNames[id] = name;
      }
    }

    final parsed = <MenuBoardItem>[];
    for (final row in itemRows) {
      final available = row['is_available'];
      if (available == false || available == 0 || available == '0') continue;
      final id = (row['id'] as num?)?.toInt() ?? parsed.length;
      final name = row['name']?.toString().trim() ?? '';
      if (name.isEmpty) continue;
      final price = double.tryParse(row['price']?.toString() ?? '0') ?? 0;
      final catId = (row['category_id'] as num?)?.toInt();
      final catName = row['category_name']?.toString().trim().isNotEmpty == true
          ? row['category_name'].toString().trim()
          : (categoryNames[catId] ?? 'Specials');

      // Prefer 9:16 portrait image (image_mobile), fallback to 16:9 (image_website), then default image.
      final portrait = _resolveImageUrl(row['image_mobile'], origin);
      final landscape = _resolveImageUrl(row['image_website'], origin);
      final fallback = _resolveImageUrl(row['image'], origin);
      final chosen = portrait.isNotEmpty
          ? portrait
          : (landscape.isNotEmpty ? landscape : fallback);

      parsed.add(
        MenuBoardItem(
          id: id,
          name: name,
          price: price,
          categoryName: catName,
          imageUrl: chosen,
          isPortraitImage: portrait.isNotEmpty,
        ),
      );
    }
    return parsed;
  }

  static List<Map<String, dynamic>> _extractList(Object? decoded) {
    if (decoded is List) {
      return decoded.whereType<Map<String, dynamic>>().toList();
    }
    if (decoded is Map<String, dynamic>) {
      final data = decoded['data'];
      if (data is List) {
        return data.whereType<Map<String, dynamic>>().toList();
      }
    }
    return const [];
  }

  static String _resolveImageUrl(Object? raw, String origin) {
    if (raw == null) return '';
    var value = raw.toString().trim();
    if (value.isEmpty || value == 'null') return '';
    if (value.startsWith('[')) {
      try {
        final decoded = jsonDecode(value);
        if (decoded is List && decoded.isNotEmpty) {
          value = decoded.first?.toString().trim() ?? '';
        }
      } catch (_) {
        return '';
      }
    }
    if (value.isEmpty) return '';
    if (value.startsWith('https://') || value.startsWith('http://')) {
      return value;
    }
    if (value.startsWith('/')) {
      return '$origin$value';
    }
    return '$origin/$value';
  }

  @override
  void dispose() {
    _slideTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const ColoredBox(
        color: Color(0xFF140C08),
        child: Center(
          child: CircularProgressIndicator(color: Color(0xFFFACC15)),
        ),
      );
    }
    if (_error != null || _items.isEmpty) {
      return ColoredBox(
        color: const Color(0xFF140C08),
        child: Center(
          child: Text(
            _error ?? 'No menu items available',
            style: const TextStyle(color: Colors.white70, fontSize: 16),
          ),
        ),
      );
    }

    final item = _items[_itemIndex % _items.length];
    final duration = widget.transitionStyle == 'none'
        ? Duration.zero
        : Duration(milliseconds: widget.transitionDurationMs);

    return ColoredBox(
      color: Colors.black,
      child: AnimatedSwitcher(
        duration: duration,
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeInCubic,
        transitionBuilder:
            widget.transitionBuilder ??
            (child, animation) => FadeTransition(
              opacity: animation,
              child: ScaleTransition(
                scale: Tween<double>(begin: 0.95, end: 1).animate(animation),
                child: child,
              ),
            ),
        child: _FullscreenMenuItemSlide(
          key: ValueKey('menu-item:${item.id}:${item.imageUrl}'),
          item: item,
        ),
      ),
    );
  }
}

class _FullscreenMenuItemSlide extends StatelessWidget {
  const _FullscreenMenuItemSlide({super.key, required this.item});

  final MenuBoardItem item;

  @override
  Widget build(BuildContext context) {
    final priceText = item.price % 1 == 0
        ? '₹${item.price.toInt()}'
        : '₹${item.price.toStringAsFixed(2)}';

    return Stack(
      fit: StackFit.expand,
      children: [
        if (item.imageUrl.isNotEmpty)
          Image.network(
            item.imageUrl,
            fit: BoxFit.cover,
            errorBuilder: (context, error, stack) => const Center(
              child: Icon(
                Icons.restaurant_menu,
                color: Color(0xFFFACC15),
                size: 56,
              ),
            ),
          )
        else
          const ColoredBox(
            color: Color(0xFF140C08),
            child: Center(
              child: Icon(
                Icons.restaurant_menu,
                color: Color(0xFFFACC15),
                size: 56,
              ),
            ),
          ),
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Container(
            padding: const EdgeInsets.fromLTRB(20, 48, 20, 34),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Colors.transparent, Colors.black87, Colors.black],
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0x33FACC15),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: const Color(0x66FACC15)),
                        ),
                        child: Text(
                          item.categoryName.toUpperCase(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Color(0xFFFACC15),
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1.1,
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        item.name,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 24,
                          fontWeight: FontWeight.w800,
                          height: 1.15,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 14),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFACC15),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    priceText,
                    style: const TextStyle(
                      color: Colors.black,
                      fontSize: 22,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
