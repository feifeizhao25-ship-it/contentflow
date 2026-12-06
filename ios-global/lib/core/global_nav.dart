import 'package:flutter/material.dart';

/// International information architecture. Not a translation of the domestic tab names.
const kGlobalNav = <({IconData icon, IconData selected, String label})>[
  (icon: Icons.menu_book_outlined, selected: Icons.menu_book, label: 'Brief'),
  (icon: Icons.edit_outlined, selected: Icons.edit, label: 'Draft'),
  (icon: Icons.inventory_2_outlined, selected: Icons.inventory_2, label: 'Shelf'),
  (icon: Icons.show_chart_outlined, selected: Icons.show_chart, label: 'Signal'),
  (icon: Icons.tune_outlined, selected: Icons.tune, label: 'Desk'),
];
