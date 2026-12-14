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

class MenuBoardWidget extends StatefulWidget {
  const MenuBoardWidget({
    super.key,
    required this.apiBaseUrl,
    required this.title,
    required this.paused,
  });

  final String apiBaseUrl;
  final String title;
  final bool paused;

  @override
  State<MenuBoardWidget> createState() => _MenuBoardWidgetState();
}

class _MenuBoardWidgetState extends State<MenuBoardWidget> {
  static final Map<String, _MenuCacheEntry> _cache = {};
  static const _cacheTtl = Duration(minutes: 5);
  static const _itemsPerPage = 6;

  List<MenuBoardItem> _items = const [];
  bool _loading = true;
  String? _error;
  int _pageIndex = 0;
  Timer? _pageTimer;

  @override
  void initState() {
    super.initState();
    _loadMenu();
    _startPaging();
  }

  @override
  void didUpdateWidget(covariant MenuBoardWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.apiBaseUrl != widget.apiBaseUrl) {
      _pageIndex = 0;
      _loadMenu();
    }
    if (oldWidget.paused != widget.paused) {
      if (widget.paused) {
        _pageTimer?.cancel();
      } else {
        _startPaging();
      }
    }
  }

  void _startPaging() {
    _pageTimer?.cancel();
    if (widget.paused) return;
    _pageTimer = Timer.periodic(const Duration(seconds: 6), (_) {
      if (!mounted || _items.length <= _itemsPerPage) return;
      final pageCount = (_items.length / _itemsPerPage).ceil();
      setState(() {
        _pageIndex = (_pageIndex + 1) % pageCount;
      });
    });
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
        final catName =
            row['category_name']?.toString().trim().isNotEmpty == true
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

      _cache[base] = _MenuCacheEntry(parsed, DateTime.now());
      if (!mounted) return;
      setState(() {
        _items = parsed;
        _loading = false;
        _error = null;
        _pageIndex = 0;
      });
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
    _pageTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: const Color(0xFF140C08),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      widget.title.toUpperCase(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Color(0xFFFACC15),
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1.5,
                      ),
                    ),
                  ),
                  if (_items.length > _itemsPerPage)
                    Text(
                      '${_pageIndex + 1} / ${(_items.length / _itemsPerPage).ceil()}',
                      style: const TextStyle(
                        color: Color(0xFFE7D6C1),
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Expanded(child: _buildBody()),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(color: Color(0xFFFACC15)),
      );
    }
    if (_error != null || _items.isEmpty) {
      return Center(
        child: Text(
          _error ?? 'No menu items available',
          style: const TextStyle(color: Colors.white70, fontSize: 14),
        ),
      );
    }

    final start = (_pageIndex * _itemsPerPage).clamp(0, _items.length);
    final end = (start + _itemsPerPage).clamp(0, _items.length);
    final visible = _items.sublist(start, end);

    return GridView.builder(
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        childAspectRatio: 0.72,
      ),
      itemCount: visible.length,
      itemBuilder: (context, index) => _MenuCard(item: visible[index]),
    );
  }
}

class _MenuCard extends StatelessWidget {
  const _MenuCard({required this.item});

  final MenuBoardItem item;

  @override
  Widget build(BuildContext context) {
    final priceText = item.price % 1 == 0
        ? '₹${item.price.toInt()}'
        : '₹${item.price.toStringAsFixed(2)}';

    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF1F140E),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0x33FACC15)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: item.imageUrl.isNotEmpty
                ? Image.network(
                    item.imageUrl,
                    fit: item.isPortraitImage ? BoxFit.cover : BoxFit.contain,
                    errorBuilder: (context, error, stack) => const Center(
                      child: Icon(Icons.restaurant_menu, color: Color(0xFFFACC15), size: 32),
                    ),
                  )
                : const Center(
                    child: Icon(Icons.restaurant_menu, color: Color(0xFFFACC15), size: 32),
                  ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  item.categoryName.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Color(0xFFC48A5A),
                    fontSize: 9,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.8,
                  ),
                ),
                const SizedBox(height: 2),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        item.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Color(0xFFFAF6F0),
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      priceText,
                      style: const TextStyle(
                        color: Color(0xFFFACC15),
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
